// Sends authentication requests and converts API errors into user-facing messages.
async function postJson(path, values) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
  } catch {
    throw new Error('Could not reach the authentication server. Make sure the backend is running.');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The authentication server returned an invalid response.');
  }

  if (!response.ok) {
    throw new Error(result.error || 'Authentication failed. Please try again.');
  }

  if (!result.user) {
    throw new Error('The authentication server did not return a user account.');
  }

  return result.user;
}

export function signIn({ email, password }) {
  return postJson('/api/auth/signin', { email, password });
}

export function signUp({ name, email, password }) {
  return postJson('/api/auth/signup', { name, email, password });
}
