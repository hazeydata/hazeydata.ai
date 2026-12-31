// TPCR Trip Planner runtime configuration.
// Single go-live switch: set ctaMode to 'checkout' (after Fred's go-live card)
// to switch hero and price-block primary buttons from waitlist to checkout and
// hide waitlist microcopy.
// previewCheckout is false in git / production builds; scripts/build-public-site.sh
// flips it to true ONLY when invoked with TPCR_PREVIEW=1 for internal preview builds.
export const TRIP_PLANNER_CONFIG = {
  ctaMode: 'waitlist', // 'waitlist' | 'checkout'
  previewCheckout: false,
  waitlistEndpoint: '/api/subscribe',
  waitlistSource: 'tpcr-trip-planner',
  testCheckoutEndpoint: '/api/trip-planner-checkout',
  liveCheckoutEndpoint: '/api/create-checkout-session',
  defaultStartDate: '2026-12-08',
  defaultEndDate: '2026-12-12',
  defaultExampleData: './example-trip-forecast.json',
  defaultParks: ['MK', 'EP', 'HS', 'AK'],
  yearViewDataBase: '../year-view-data',
};
