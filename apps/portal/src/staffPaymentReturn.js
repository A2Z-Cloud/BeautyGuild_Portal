// What the neutral page shown after a STAFF payment link says. The customer paid on their own device and may not have an account, so this says
// nothing about records, sign-in or the member portal, and shows nothing from the address except whether they paid or backed out.
export function staffReturnView(search) {
  const result = new URLSearchParams(String(search || '').replace(/^\?/, '')).get('result');
  if (result === 'cancelled')
    return {
      cancelled: true,
      eyebrow: 'PAYMENT STATUS',
      title: 'Payment cancelled',
      notice: 'Nothing was charged',
      message:
        'You left the payment page before paying. If you still want to pay, please ask the Guild for a new payment link.',
    };
  return {
    cancelled: false,
    eyebrow: 'PAYMENT STATUS',
    title: 'Payment received',
    notice: 'Thank you',
    message: 'We have received your payment. The Guild will confirm by email. You can now close this page.',
  };
}
