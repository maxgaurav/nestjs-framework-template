// "Sign in with a passkey" on the authorization page: options from the server, the browser's
// passkey prompt, then the signed result posted as a form (the server redirects as for a password).
(() => {
  const button = document.querySelector('[data-passkey-sign-in]');
  if (!button || !window.PublicKeyCredential || !navigator.credentials) {
    return;
  }
  button.hidden = false;
  const form = button.form;

  const decode = (value) => {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  };
  const encode = (buffer) =>
    btoa(String.fromCharCode(...new Uint8Array(buffer)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = await fetch(button.dataset.options, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`Passkey options: ${response.status}`);
      }
      const options = await response.json();
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: decode(options.challenge),
          rpId: options.rpId,
          timeout: options.timeout,
          userVerification: options.userVerification,
          allowCredentials: options.allowCredentials.map((allowed) => ({
            ...allowed,
            id: decode(allowed.id),
          })),
        },
      });
      form.elements.credential.value = JSON.stringify({
        id: credential.id,
        rawId: encode(credential.rawId),
        type: credential.type,
        response: {
          clientDataJSON: encode(credential.response.clientDataJSON),
          authenticatorData: encode(credential.response.authenticatorData),
          signature: encode(credential.response.signature),
          userHandle: credential.response.userHandle
            ? encode(credential.response.userHandle)
            : null,
        },
      });
      form.submit();
    } catch (error) {
      // Cancelled prompt or no passkey: the other sign-in methods stay available
      console.warn(error);
      button.disabled = false;
    }
  });
})();
