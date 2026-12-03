# Catalyst sign-up email

**Status:** Template copy ready; apply and verify in the Catalyst Development environment. Do not change Production without approval.

Catalyst sends the verification/password email after `catalyst.auth.signUp`. With the client switch `VITE_PORTAL_SIGNUP_REDIRECT=true` (off by default; client only, there is no function part) the portal supplies the application-specific `redirect_url` from the shared return list in `apps/portal/src/returnRoutes.js`. With it off the portal sends the portal home, as before, and the sign-up page shows the original copy; Catalyst inserts its generated confirmation link into `%LINK%`. Catalyst's supported placeholders are `%EMAIL%`, `%APP_NAME%` and `%LINK%`.

## Development template

In **Catalyst Development > Authentication > Email Templates > Email Verification**, choose **Edit** and use:

**Subject**

```text
Finish setting up your Beauty Guild account
```

**Message**

```html
<div style="margin:0;background:#f8f4f6;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#241a20">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-top:6px solid #d4145a;padding:32px">
    <p style="margin:0 0 8px;color:#d4145a;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">The Beauty Guild</p>
    <h1 style="margin:0 0 20px;font-size:26px;line-height:1.25">Choose your password</h1>
    <p style="margin:0 0 16px;line-height:1.6">Thank you for creating your Beauty Guild account with %EMAIL%.</p>
    <p style="margin:0 0 24px;line-height:1.6">Choose your password using the secure link below. When you finish, we will bring you back to your application so you can continue where you left off.</p>
    <p style="margin:0 0 24px"><a href="%LINK%" style="display:inline-block;background:#d4145a;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 20px;border-radius:4px">Choose my password</a></p>
    <p style="margin:0 0 8px;line-height:1.6">If the button does not work, copy and paste this address into your browser:</p>
    <p style="margin:0 0 24px;word-break:break-all"><a href="%LINK%" style="color:#a40f45">%LINK%</a></p>
    <p style="margin:0;color:#655861;font-size:13px;line-height:1.5">If you did not request this account, you can ignore this email.</p>
  </div>
</div>
```

Save the template in Development only.

## Verification gate

Build the Development client with `VITE_PORTAL_SIGNUP_REDIRECT=true` first.

1. Start each application route, choose Create account and use a new test inbox:
   - `/membership/buy`
   - `/accreditation/new`
   - `/insurance/buy` if the combined journey is disabled
2. Confirm the email subject, Guild copy, pink button, fallback link and sender display correctly on desktop and mobile.
3. Open the link, choose a password and confirm the browser returns to the exact application hash route.
4. **Answers check (open risk).** Application answers are kept in `sessionStorage` (`apps/portal/src/storedState.js`), which belongs to one browser tab. If the email link opens a new tab, those answers are not there. Record, per route and per mail client (desktop and mobile), whether the link opens in the same tab and whether the answers are still filled in. Do not change the storage to work round it without a privacy review.
5. **Pending save check.** The `intent=save` flag is not carried in the redirect and does not need to be: when a signed-out visitor chooses Save on `/membership/buy` or `/insurance/buy` (and the combined journey), `savedDraft.js` writes a copy of the answers and a waiting marker to `localStorage` for 24 hours, and the page restores it and saves once when the visitor arrives signed in. Confirm the draft is saved exactly once. The accreditation journey (`/accreditation/new`) has no pending save, so only step 4 applies there.
6. Record the inbox, time, route and result (including steps 4 and 5) in REV-2 and REV-6. Remove the test account/data afterwards.

Do not copy the template to Production until the Guild approves the wording and the Development sign-up passes.

Sources: [Catalyst email-template configuration](https://docs.catalyst.zoho.com/en/tutorials/hosted-login-app/java/configure-email-templates/), [Catalyst placeholders](https://docs.catalyst.zoho.com/en/cloud-scale/help/authentication/email-templates/benefits-and-key-concepts/).
