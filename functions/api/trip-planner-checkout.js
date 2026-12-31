/**
 * Cloudflare Pages Function: POST /api/trip-planner-checkout
 *
 * TEST-MODE ONLY Stripe Checkout endpoint for the TPCR Trip Planner ($29.99/yr) preview.
 * Reads ONLY STRIPE_TEST_SECRET_KEY (must start with sk_test_) and STRIPE_TEST_PRICE_ID.
 * Never reads STRIPE_SECRET_KEY or live Stripe objects.
 */

function corsHeaders(origin) {
  const allowed =
    origin === 'https://hazeydata.ai' ||
    origin === 'https://www.hazeydata.ai' ||
    (typeof origin === 'string' && /^https:\/\/[a-z0-9-]+\.hazeydata\.pages\.dev$/i.test(origin));
  return {
    ...(allowed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

export async function handleTripPlannerCheckout(request, env, fetchImpl = fetch) {
  const origin = request.headers.get('Origin') || '';
  const headers = { 'Cache-Control': 'no-store', ...corsHeaders(origin) };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST, OPTIONS', ...headers } });
  }

  const testKey = env?.STRIPE_TEST_SECRET_KEY || '';
  const testPriceId = env?.STRIPE_TEST_PRICE_ID || '';

  if (!testKey || !testPriceId) {
    return Response.json(
      {
        status: 'test_key_missing',
        error: 'Stripe test checkout is wired, but STRIPE_TEST_SECRET_KEY (sk_test_...) and STRIPE_TEST_PRICE_ID are not set in this preview environment. Ask Fred to provide a Stripe test-mode key and $29.99/yr test Price ID.',
      },
      { status: 503, headers }
    );
  }

  if (!testKey.startsWith('sk_test_')) {
    return Response.json(
      {
        status: 'invalid_key_mode',
        error: 'Refusing non-test Stripe key. Only sk_test_ keys are permitted on this endpoint.',
      },
      { status: 400, headers }
    );
  }

  const reqOrigin = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.append('mode', 'subscription');
  params.append('line_items[0][price]', testPriceId);
  params.append('line_items[0][quantity]', '1');
  params.append('success_url', `${reqOrigin}/theme-park-crowd-report/trip-planner?checkout=success`);
  params.append('cancel_url', `${reqOrigin}/theme-park-crowd-report/trip-planner?checkout=cancel`);

  try {
    const res = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${testKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const session = await res.json();
    if (!res.ok || !session?.url) {
      return Response.json(
        { status: 'stripe_error', error: session?.error?.message || 'Stripe test checkout failed.' },
        { status: 502, headers }
      );
    }
    return Response.json({ status: 'ok', url: session.url }, { status: 200, headers });
  } catch {
    return Response.json({ status: 'network_error', error: 'Could not reach Stripe test API.' }, { status: 502, headers });
  }
}

export const onRequest = (context) => handleTripPlannerCheckout(context.request, context.env);
