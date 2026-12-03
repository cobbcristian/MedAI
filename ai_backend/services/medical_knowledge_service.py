import hashlib
import json
import math
import os
import re
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional

import pdfplumber
from openai import OpenAI


def _safe_text(value: str) -> str:
    return re.sub(r"\s+", " ", (value or "").strip())


def _tokenize(text: str) -> List[str]:
    return [t for t in re.findall(r"[a-zA-Z0-9]+", (text or "").lower()) if len(t) > 1]


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


@dataclass
class KnowledgeChunk:
    id: str
    title: str
    source: str
    text: str
    added_at: str
    embedding: Optional[List[float]] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "source": self.source,
            "text": self.text,
            "added_at": self.added_at,
            "embedding": self.embedding,
        }


class MedicalKnowledgeService:
    def __init__(self) -> None:
        self._base_dir = Path(__file__).resolve().parent.parent / "data" / "medical_knowledge"
        self._base_dir.mkdir(parents=True, exist_ok=True)
        self._chunks_file = self._base_dir / "chunks.jsonl"
        self._chunks: List[KnowledgeChunk] = []
        self._index: Dict[str, KnowledgeChunk] = {}
        self._openai_key = os.environ.get("OPENAI_API_KEY")
        self._client = OpenAI(api_key=self._openai_key) if self._openai_key else None
        self._load_chunks()

    def _load_chunks(self) -> None:
        self._chunks = []
        self._index = {}
        if not self._chunks_file.is_file():
            return
        for line in self._chunks_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                payload = json.loads(line)
                chunk = KnowledgeChunk(
                    id=payload["id"],
                    title=payload["title"],
                    source=payload["source"],
                    text=payload["text"],
                    added_at=payload["added_at"],
                    embedding=payload.get("embedding"),
                )
                self._chunks.append(chunk)
                self._index[chunk.id] = chunk
            except (json.JSONDecodeError, KeyError):
                continue

    def _append_chunk(self, chunk: KnowledgeChunk) -> None:
        self._chunks.append(chunk)
        self._index[chunk.id] = chunk
        with open(self._chunks_file, "a", encoding="utf-8") as f:
            f.write(json.dumps(chunk.to_dict(), ensure_ascii=True) + "\n")

    def _rewrite_chunks_file(self) -> None:
        with open(self._chunks_file, "w", encoding="utf-8") as f:
            for chunk in self._chunks:
                f.write(json.dumps(chunk.to_dict(), ensure_ascii=True) + "\n")

    def _extract_text(self, filename: str, body: bytes) -> str:
        lower_name = (filename or "").lower()
        if lower_name.endswith(".pdf"):
            pages: List[str] = []
            with pdfplumber.open(BytesIO(body)) as pdf:
                for page in pdf.pages:
                    pages.append(page.extract_text() or "")
            return "\n".join(pages)
        return body.decode("utf-8", errors="ignore")

    def _chunk_text(self, raw_text: str, max_chars: int = 1200, overlap: int = 180) -> List[str]:
        text = raw_text.strip()
        if not text:
            return []
        text = re.sub(r"\n{3,}", "\n\n", text)
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        chunks: List[str] = []
        current = ""
        for paragraph in paragraphs:
            paragraph = _safe_text(paragraph)
            if len(paragraph) > max_chars:
                words = paragraph.split(" ")
                local = ""
                for word in words:
                    candidate = f"{local} {word}".strip()
                    if len(candidate) > max_chars and local:
                        chunks.append(local)
                        local = word
                    else:
                        local = candidate
                if local:
                    if current:
                        combined = f"{current} {local}".strip()
                        if len(combined) <= max_chars:
                            current = combined
                        else:
                            chunks.append(current)
                            current = local
                    else:
                        current = local
                continue

            candidate = f"{current} {paragraph}".strip() if current else paragraph
            if len(candidate) <= max_chars:
                current = candidate
            else:
                chunks.append(current)
                carry = current[-overlap:].strip() if overlap and current else ""
                current = f"{carry} {paragraph}".strip() if carry else paragraph
        if current:
            chunks.append(current)
        return [c for c in (_safe_text(c) for c in chunks) if c]

    def _embed_text(self, text: str) -> Optional[List[float]]:
        if not self._client:
            return None
        try:
            result = self._client.embeddings.create(
                model="text-embedding-3-small",
                input=text,
            )
            return result.data[0].embedding
        except Exception:
            return None

    def ingest_document(self, filename: str, body: bytes, source: Optional[str] = None) -> Dict[str, Any]:
        raw_text = self._extract_text(filename, body)
        chunks = self._chunk_text(raw_text)
        if not chunks:
            return {"ingested_chunks": 0, "duplicates_skipped": 0}

        ingested = 0
        duplicates = 0
        title = source or filename or "Medical Source"
        now = datetime.now().isoformat()

        for chunk_text in chunks:
            chunk_key = hashlib.sha256(f"{title}:{chunk_text}".encode("utf-8")).hexdigest()
            chunk_id = f"mk_{chunk_key[:20]}"
            if chunk_id in self._index:
                duplicates += 1
                continue

            chunk = KnowledgeChunk(
                id=chunk_id,
                title=title,
                source=filename,
                text=chunk_text,
                added_at=now,
                embedding=self._embed_text(chunk_text),
            )
            self._append_chunk(chunk)
            ingested += 1

        return {"ingested_chunks": ingested, "duplicates_skipped": duplicates}

    def _fallback_score(self, question: str, chunk_text: str) -> float:
        q_tokens = set(_tokenize(question))
        c_tokens = _tokenize(chunk_text)
        if not q_tokens or not c_tokens:
            return 0.0
        overlap = sum(1 for t in c_tokens if t in q_tokens)
        return overlap / max(len(q_tokens), 1)

    def search(self, question: str, top_k: int = 5) -> List[Dict[str, Any]]:
        top_k = max(1, min(top_k, 10))
        if not self._chunks:
            return []

        q_embedding = self._embed_text(question)
        scored: List[Dict[str, Any]] = []

        for chunk in self._chunks:
            score = (
                _cosine_similarity(q_embedding, chunk.embedding)
                if q_embedding is not None and chunk.embedding is not None
                else self._fallback_score(question, chunk.text)
            )
            scored.append(
                {
                    "id": chunk.id,
                    "title": chunk.title,
                    "source": chunk.source,
                    "text": chunk.text,
                    "score": float(score),
                }
            )

        scored.sort(key=lambda item: item["score"], reverse=True)
        return scored[:top_k]

    def answer_with_citations(
        self,
        question: str,
        top_k: int = 5,
        health_brief: Optional[str] = None,
    ) -> Dict[str, Any]:
        hits = self.search(question, top_k=top_k)
        brief = (health_brief or "").strip()
        if not hits and not brief:
            return {
                "answer": "I do not have enough indexed medical knowledge yet. Please ingest trusted medical sources first.",
                "citations": [],
                "disclaimer": "This is not medical advice. Consult a licensed healthcare provider.",
            }

        context_lines = [
            f"[{idx + 1}] {item['title']} ({item['source']}): {item['text']}"
            for idx, item in enumerate(hits)
        ]
        context = "\n".join(context_lines)
        system = (
            "You are MedAI, a cautious educational health assistant. "
            "Use the member's Apple Health summary when it is relevant, and the cited sources for general medical context. "
            "Do not invent measurements that are not in the summary or the sources. "
            "Cite sources like [1]. This is not a diagnosis. "
            "If the question may be an emergency, tell the person to call 911."
        )
        if brief:
            system = f"{system}\n\nApple Health summary:\n{brief}"

        if self._client and (hits or brief):
            try:
                completion = self._client.chat.completions.create(
                    model="gpt-4o-mini",
                    messages=[
                        {"role": "system", "content": system},
                        {
                            "role": "user",
                            "content": (
                                f"Question: {question}\n\nContext:\n{context or 'No indexed sources.'}\n\n"
                                "Answer in plain English with citations when sources are present."
                            ),
                        },
                    ],
                    max_tokens=500,
                )
                answer = (completion.choices[0].message.content or "").strip()
            except Exception:
                answer = (
                    "I found relevant medical references but could not generate a full synthesis. "
                    "Review the cited sources directly."
                )
                if brief:
                    answer = f"{answer}\n\nApple Health summary:\n{brief}"
        elif hits:
            answer = (
                "Based on indexed references: "
                + " ".join(f"[{i + 1}] {hit['text'][:220]}..." for i, hit in enumerate(hits))
            )
        else:
            answer = (
                "Indexed medical sources are not available yet. "
                "This educational note uses the Apple Health summary on file and is not a diagnosis."
            )

        if brief and not self._client:
            answer = f"{answer}\n\nApple Health summary:\n{brief}"

        citations = [
            {
                "id": hit["id"],
                "title": hit["title"],
                "source": hit["source"],
                "score": round(hit["score"], 4),
                "excerpt": hit["text"][:300],
            }
            for hit in hits
        ]
        return {
            "answer": answer,
            "citations": citations,
            "disclaimer": "This is not medical advice. Consult a licensed healthcare provider.",
        }

    def stats(self) -> Dict[str, Any]:
        unique_sources = len({c.source for c in self._chunks})
        with_embeddings = sum(1 for c in self._chunks if c.embedding is not None)
        return {
            "total_chunks": len(self._chunks),
            "unique_sources": unique_sources,
            "embedded_chunks": with_embeddings,
            "embedding_enabled": bool(self._client),
        }

    def reembed_all_missing(self, limit: Optional[int] = None) -> Dict[str, Any]:
        if not self._client:
            return {
                "updated": 0,
                "skipped": len(self._chunks),
                "message": "OPENAI_API_KEY is not configured for embeddings.",
            }

        max_count = len(self._chunks) if limit is None else max(0, min(limit, len(self._chunks)))
        updated = 0
        checked = 0
        for chunk in self._chunks:
            if checked >= max_count:
                break
            checked += 1
            if chunk.embedding is not None:
                continue
            embedding = self._embed_text(chunk.text)
            if embedding is not None:
                chunk.embedding = embedding
                updated += 1

        if updated:
            self._rewrite_chunks_file()

        return {
            "updated": updated,
            "checked": checked,
            "remaining_without_embeddings": sum(1 for c in self._chunks if c.embedding is None),
        }
