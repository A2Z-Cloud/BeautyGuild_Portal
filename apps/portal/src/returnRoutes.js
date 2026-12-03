// The application pages a visitor may be sent back to after signing in or creating an account. One list for the account pages
// and the sign-up email redirect, so neither can send a visitor anywhere else.
export const RETURN_ROUTES = Object.freeze([
  '/membership/new',
  '/insurance/new',
  '/accreditation/new',
  '/membership/buy',
  '/insurance/buy',
]);
export const validReturn = path => (RETURN_ROUTES.includes(path) ? path : '/');

// Account-creation copy. With the sign-up redirect switch (VITE_PORTAL_SIGNUP_REDIRECT) off, or no application to return to,
// the copy is the original; only an application route promises to bring the visitor back to it.
export function signupCopy(returnTo, redirectOn) {
  if (!redirectOn)
    return {
      intro: 'We will email you a link to finish setting up your account.',
      done: 'Thank you. Check your email for a link to finish setting up your account.',
    };
  return {
    intro: 'Enter your details now. We will then email a secure link where you choose your password.',
    done:
      validReturn(returnTo) === '/'
        ? 'Thank you. Open the Beauty Guild email and choose your password to finish setting up your account.'
        : 'Thank you. Open the Beauty Guild email, choose your password, and we will bring you back to your application.',
  };
}
