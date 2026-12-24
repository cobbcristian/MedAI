/** Prefix for deployments served under a subdirectory, e.g. GitHub Pages `/MedAI`. */
export function appBasePath() {
  const publicUrl = process.env.PUBLIC_URL || '';
  if (publicUrl.startsWith('/')) {
    return publicUrl.replace(/\/$/, '');
  }
  return '';
}

export function appPath(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${appBasePath()}${normalized}`;
}

export function appUrl(path) {
  if (typeof window === 'undefined') return appPath(path);
  return `${window.location.origin}${appPath(path)}`;
}
