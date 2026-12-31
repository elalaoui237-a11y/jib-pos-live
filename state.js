/* Jib — shared app state and the few hooks screens call back into. */

export const state = {
  route: 'sale',
  settings: null,
  products: [],
  cart: [],
  customerId: null,
  customerName: '',
  discount: 0,
  heldId: null,
  note: '',
  q: '',
  cat: null,
  lastSale: null,
  sync: { online: true, pending: 0, configured: false, state: 'local' },
  installPrompt: null
};

export const hooks = {
  rerender: () => {},
  navigate: () => {},
  reloadProducts: async () => {},
  addToCart: () => {},
  refreshSync: async () => {},
  renderSale: () => {},
  startApp: () => {},
  renderShell: () => {}
};

export function cartSubtotal() {
  return state.cart.reduce((sum, l) => sum + Math.round(l.price * l.qty), 0);
}

export function cartCount() {
  return state.cart.reduce((n, l) => n + l.qty, 0);
}

export function clearCart() {
  state.cart = [];
  state.customerId = null;
  state.customerName = '';
  state.discount = 0;
  state.heldId = null;
  state.note = '';
}
