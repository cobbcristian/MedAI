/** Build a visit timeline only from stored intake fields. Never invent progress. */

export function formatSubmittedAtEt(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date) + ' ET';
}

export function paymentLabel(paymentStatus) {
  const status = String(paymentStatus || 'unpaid').toLowerCase();
  if (status === 'paid') return 'Paid';
  if (status === 'refunded' || status === 'partially_refunded') return 'Refunded';
  if (status === 'pending') return 'Payment pending';
  if (status === 'failed') return 'Payment failed';
  if (status === 'canceled' || status === 'cancelled') return 'Payment canceled';
  if (status === 'expired') return 'Checkout expired';
  return 'Unpaid';
}

export function canRetryPayment(paymentStatus) {
  const status = String(paymentStatus || 'unpaid').toLowerCase();
  return !['paid', 'refunded', 'partially_refunded', 'pending'].includes(status);
}

export function reviewLabel(clinicianStatus, intakeStatus) {
  const clinician = String(clinicianStatus || 'pending_review').toLowerCase();
  if (clinician === 'prescribed') return 'Clinician prescribed';
  if (clinician === 'not_prescribed') return 'Clinician did not prescribe';
  if (clinician === 'needs_info') return 'Clinician requested more information';
  if (String(intakeStatus || '') === 'awaiting_payment') return 'Waiting for payment before review';
  return 'Pending clinician review';
}

export function buildVisitTimeline(confirm) {
  if (!confirm) return [];
  const payment = String(confirm.payment_status || 'unpaid').toLowerCase();
  const clinician = String(confirm.clinician_status || 'pending_review').toLowerCase();
  const paid = payment === 'paid';
  const refunded = payment === 'refunded' || payment === 'partially_refunded';
  const pending = payment === 'pending';
  const reviewComplete = clinician === 'prescribed' || clinician === 'not_prescribed';
  const pharmacy = confirm.pharmacy_name || (confirm.selected_pharmacy ? confirm.selected_pharmacy : '');

  const steps = [
    {
      id: 'submitted',
      title: 'Request submitted',
      detail: formatSubmittedAtEt(confirm.submitted_at),
      complete: Boolean(confirm.submitted_at),
    },
    {
      id: 'payment',
      title: 'Payment',
      detail: paymentLabel(payment),
      complete: paid || refunded,
    },
    {
      id: 'review',
      title: 'Clinician review',
      detail: reviewLabel(clinician, confirm.status),
      complete: reviewComplete,
    },
  ];

  let nextDetail = 'A clinician will review your request.';
  if (clinician === 'prescribed') {
    nextDetail = pharmacy
      ? `Your prescription goes to ${pharmacy}. You pay the pharmacy directly.`
      : 'Your prescription goes to your chosen pharmacy. You pay the pharmacy directly.';
  } else if (clinician === 'not_prescribed') {
    nextDetail = 'A clinician reviewed the request and did not prescribe. Check refund status on this page.';
  } else if (pending) {
    nextDetail = 'Payment is still being confirmed. Check back shortly.';
  } else if (!paid && !refunded) {
    nextDetail = 'Complete payment to send this visit for clinician review.';
  }

  steps.push({
    id: 'next',
    title: 'Next step',
    detail: nextDetail,
    complete: clinician === 'prescribed' || clinician === 'not_prescribed',
  });
  return steps;
}
