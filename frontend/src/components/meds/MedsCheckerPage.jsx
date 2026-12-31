import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Container,
  TextField,
  Typography,
} from '@mui/material';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { coverageWording, lowestCostVerdict } from '../../utils/medsVerdict';
import { cashEstimateFromCostPlus } from '../../utils/costBreakdown';

const MedsCheckerPage = () => {
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();
  const prefill = searchParams.get('drug') || '';
  const [query, setQuery] = useState(prefill);
  const [options, setOptions] = useState([]);
  const [searchError, setSearchError] = useState(null);
  const [cash, setCash] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [cards, setCards] = useState([]);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [planCandidates, setPlanCandidates] = useState([]);
  const [claims, setClaims] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [scanNote, setScanNote] = useState(null);

  useEffect(() => {
    if (!prefill) return;
    setQuery(prefill);
  }, [prefill]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    api
      .get('/api/meds/insurance')
      .then(({ data }) => {
        if (!active) return;
        const list = data.cards || [];
        setCards(list);
        if (list[0]?.id) setSelectedCardId(list[0].id);
      })
      .catch(() => {
        if (active) setCards([]);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const searchDrugs = async (value) => {
    const q = String(value || '').trim();
    if (q.length < 2) {
      setOptions([]);
      return;
    }
    setSearchError(null);
    try {
      const { data } = await api.get('/api/meds/search', { params: { q } });
      const names = [];
      if (data?.concept?.name) names.push(data.concept.name);
      (data?.generic_equivalents || []).forEach((item) => item?.name && names.push(item.name));
      (data?.brand_names || []).forEach((item) => item?.name && names.push(item.name));
      setOptions([...new Set(names)]);
    } catch (e) {
      setSearchError(getApiErrorMessage(e) || 'Search failed. Try again.');
      setOptions([]);
    }
  };

  const runLookup = async (drugName) => {
    const drug = String(drugName || query).trim();
    if (drug.length < 2) return;
    setBusy(true);
    setError(null);
    setCash(null);
    setAnswer(null);
    try {
      const prices = await api.get('/api/meds/prices', { params: { drug, quantity: 30 } });
      setCash(prices.data);
      if (isAuthenticated) {
        const payload = { drug, quantity: 30 };
        if (selectedCardId) payload.card_id = selectedCardId;
        const answered = await api.post('/api/meds/answer', payload);
        setAnswer(answered.data);
      }
    } catch (e) {
      setError(getApiErrorMessage(e) || 'Could not load prices. Retry.');
    } finally {
      setBusy(false);
    }
  };

  const uploadCard = async (file) => {
    if (!file || !isAuthenticated) return;
    setScanNote(null);
    const form = new FormData();
    form.append('front', file);
    try {
      const { data } = await api.post('/api/meds/insurance/scan', form);
      setPlanCandidates(data.plan_candidates || []);
      setScanNote('Card scanned. Confirm the plan below. The image is not stored.');
      const saved = await api.post('/api/meds/insurance', {
        kind: data.kind,
        ...(data.extracted || {}),
      });
      if (saved.data?.card) {
        setCards((prev) => [saved.data.card, ...prev.filter((card) => card.id !== saved.data.card.id)]);
        setSelectedCardId(saved.data.card.id);
      }
    } catch (e) {
      setScanNote(getApiErrorMessage(e) || 'Card scan failed. You can continue without insurance.');
    }
  };

  const choosePlan = async (planKey) => {
    if (!selectedCardId || !planKey) return;
    try {
      const { data } = await api.put(`/api/meds/insurance/${selectedCardId}/plan`, { plan_key: planKey });
      if (data.card) {
        setCards((prev) => prev.map((card) => (card.id === data.card.id ? data.card : card)));
      }
      await runLookup(query);
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  };

  const uploadReceipt = async (file) => {
    if (!file || !isAuthenticated) return;
    const form = new FormData();
    form.append('file', file);
    form.append('save', 'true');
    try {
      await api.post('/api/meds/claims/scan', form);
      const list = await api.get('/api/meds/claims');
      setClaims(list.data);
    } catch (e) {
      setError(getApiErrorMessage(e) || 'Receipt scan failed. Retry.');
    }
  };

  const loadClaims = async () => {
    if (!isAuthenticated) return;
    try {
      const { data } = await api.get('/api/meds/claims');
      setClaims(data);
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  };

  const costPlusRows = cash?.cost_plus?.length
    ? cash.cost_plus
    : (answer?.cash_prices?.cost_plus || []);
  const cashEstimate = cashEstimateFromCostPlus(costPlusRows, query);
  const cashRange = Boolean(cashEstimate.available && cashEstimate.amount == null);
  const bestCash = cashEstimate.available && cashEstimate.amount != null
    ? { ...costPlusRows.find((row) => Number(row.price_total_with_shipping) === cashEstimate.amount) }
    : null;
  const cashTotal = cashRange
    ? null
    : (cashEstimate.amount ?? answer?.cash_prices?.best_cost_plus?.price_total_with_shipping ?? null);
  const insuranceAmount = answer?.estimated_copay?.amount ?? null;
  const verdict = useMemo(
    () =>
      lowestCostVerdict({
        cashTotal,
        cashMin: cashRange ? cashEstimate.min : null,
        cashMax: cashRange ? cashEstimate.max : null,
        insuranceAmount,
        covered: answer?.coverage?.covered,
        estimateOnly: Boolean(answer?.estimate_only),
        coverageAvailable: Boolean(answer?.coverage?.data_available),
      }),
    [cashTotal, cashRange, cashEstimate.min, cashEstimate.max, insuranceAmount, answer],
  );

  const intakePath = (() => {
    const drug = String(query || '').toLowerCase();
    if (/semaglutide|tirzepatide|wegovy|zepbound/.test(drug)) return '/intake/glp1';
    if (/finasteride|minoxidil/.test(drug)) return '/intake/hair';
    if (/sildenafil|tadalafil/.test(drug)) return '/intake/ed';
    if (/tretinoin/.test(drug)) return '/intake/acne';
    return '/intake/refill';
  })();

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 } }}>
      <Typography variant="h3" sx={{ mb: 1 }}>
        Medication prices
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Compare cash prices with insurance formulary details. Coverage is never guaranteed.
      </Typography>

      <Card sx={{ p: 3, mb: 3 }}>
        <Autocomplete
          freeSolo
          options={options}
          inputValue={query}
          onInputChange={(_, value) => {
            setQuery(value);
            searchDrugs(value);
          }}
          renderInput={(params) => <TextField {...params} label="Search a medication" />}
        />
        {searchError && (
          <Alert severity="warning" sx={{ mt: 2 }} action={<Button onClick={() => searchDrugs(query)}>Retry</Button>}>
            {searchError}
          </Alert>
        )}
        <Button sx={{ mt: 2 }} variant="contained" disabled={busy} onClick={() => runLookup(query)}>
          {busy ? 'Checking…' : 'Check prices'}
        </Button>
      </Card>

      <Card sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Insurance (optional)
        </Typography>
        {!isAuthenticated ? (
          <Alert severity="info">
            Cash prices are available without an account. Sign in to add insurance details.{' '}
            <RouterLink to="/login">Sign in</RouterLink>
          </Alert>
        ) : (
          <>
            <Button variant="outlined" component="label" sx={{ mr: 1 }}>
              Upload insurance card
              <input hidden type="file" accept="image/*" onChange={(e) => uploadCard(e.target.files?.[0])} />
            </Button>
            <Button variant="text" onClick={() => runLookup(query)}>
              Continue without insurance
            </Button>
            {scanNote && (
              <Alert severity="info" sx={{ mt: 2 }}>
                {scanNote}
              </Alert>
            )}
            {cards.length > 0 && (
              <Box sx={{ mt: 2 }}>
                {cards.map((card) => (
                  <Typography key={card.id} variant="body2">
                    {card.payer_name || 'Saved card'} · member ID {card.member_id_masked || card.member_id_last4 || 'masked'}
                    {card.plan_label ? ` · ${card.plan_label}` : ''}
                  </Typography>
                ))}
              </Box>
            )}
            {planCandidates.length > 0 && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2">Matched plans</Typography>
                {planCandidates.map((plan) => (
                  <Button key={plan.plan_key} size="small" onClick={() => choosePlan(plan.plan_key)}>
                    {plan.name}
                  </Button>
                ))}
              </Box>
            )}
          </>
        )}
      </Card>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={() => runLookup(query)}>Retry</Button>}>
          {error}
        </Alert>
      )}

      {(cash || answer) && (
        <Card sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Results
          </Typography>
          {cashTotal != null ? (
            <Typography sx={{ mb: 1 }}>
              Cash price: ${Number(cashTotal).toFixed(2)} incl. shipping
              {bestCash?.source ? ` · ${bestCash.source}` : ''}
            </Typography>
          ) : cashRange ? (
            <Typography sx={{ mb: 1 }}>Cash price: {cashEstimate.display}</Typography>
          ) : (
            <Typography sx={{ mb: 1 }}>No cash price found. Price set by pharmacy.</Typography>
          )}
          {cash?.nadac_benchmark && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              NADAC benchmark: {cash.nadac_benchmark.acquisition_cost != null
                ? `$${Number(cash.nadac_benchmark.acquisition_cost).toFixed(2)}`
                : `$${cash.nadac_benchmark.per_unit} per ${cash.nadac_benchmark.pricing_unit || 'unit'}`}
              {' · '}
              {cash.nadac_benchmark.source}
            </Typography>
          )}
          {answer && (
            <>
              {answer.estimate_only && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Estimate only: your employer plan has no public formulary.
                </Alert>
              )}
              <Typography sx={{ mb: 1 }}>{coverageWording(answer.coverage)}</Typography>
              {answer.coverage?.best && (
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Tier: {answer.coverage.best.tier_label || answer.coverage.best.tier || 'not listed'}
                  {answer.coverage.best.prior_authorization ? ' · Prior authorization listed' : ''}
                  {answer.coverage.best.step_therapy ? ' · Step therapy listed' : ''}
                  {answer.coverage.best.quantity_limit ? ` · Quantity limit: ${answer.coverage.best.quantity_limit}` : ''}
                  {answer.estimated_copay?.amount != null ? ` · Cost share estimate: $${Number(answer.estimated_copay.amount).toFixed(2)}` : ''}
                </Typography>
              )}
              {answer.summary && (
                <Typography variant="body2" sx={{ mb: 2 }}>
                  {answer.summary}
                </Typography>
              )}
              {(answer.alternatives || []).length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle2">Alternatives</Typography>
                  {answer.alternatives.map((alt) => (
                    <Typography key={alt.name} variant="body2">
                      {alt.name}
                      {alt.coverage?.tier_label ? ` · ${alt.coverage.tier_label}` : ''}
                      {alt.cash_price?.price_total_with_shipping != null
                        ? ` · cash $${Number(alt.cash_price.price_total_with_shipping).toFixed(2)} incl. shipping`
                        : ''}
                      {alt.cheapest_cash_price?.price_total_with_shipping != null
                        ? ` · cash $${Number(alt.cheapest_cash_price.price_total_with_shipping).toFixed(2)} incl. shipping`
                        : ''}
                    </Typography>
                  ))}
                </Box>
              )}
            </>
          )}
          <Alert severity="info">{verdict}</Alert>
        </Card>
      )}

      {isAuthenticated && (
        <Card sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Receipt or EOB scan (optional)
          </Typography>
          <Button variant="outlined" component="label" sx={{ mr: 1 }}>
            Scan receipt
            <input hidden type="file" accept="image/*" onChange={(e) => uploadReceipt(e.target.files?.[0])} />
          </Button>
          <Button variant="text" onClick={loadClaims}>
            Load saved claims
          </Button>
          {claims?.summary && (
            <Typography sx={{ mt: 2 }}>
              Spend summary: patient paid ${Number(claims.summary.patient_paid || claims.summary.total_patient_paid || 0).toFixed(2)}
            </Typography>
          )}
          {(claims?.claims || []).map((claim) => (
            <Typography key={claim.id} variant="body2">
              {claim.drug_name} · {claim.service_date || 'date n/a'} · paid {claim.patient_paid ?? 'n/a'}
            </Typography>
          ))}
        </Card>
      )}

      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="contained" component={RouterLink} to={intakePath}>
          Start a $49 visit
        </Button>
        <Button variant="outlined" component={RouterLink} to="/intake/refill">
          Ask about a refill
        </Button>
      </Box>
    </Container>
  );
};

export default MedsCheckerPage;
