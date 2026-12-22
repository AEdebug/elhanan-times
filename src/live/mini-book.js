// A2's coupon: a live mini order book on Ladder's engine. Your order joins the
// queue at the best price on your side and fills only when real trades reach it.
const QTY = 0.01;
const px = (p) => p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (q) => (q >= 1 ? q.toFixed(3) : q.toFixed(5));

export class MiniBook {
  constructor(el, backend, listeners) {
    this.el = el;
    this.backend = backend;
    this.asksEl = el.querySelector('.mb-asks');
    this.bidsEl = el.querySelector('.mb-bids');
    this.midEl = el.querySelector('.mb-mid');
    this.status = el.querySelector('.mb-status');
    this.buttons = [...el.querySelectorAll('.mb-btn')];
    this.order = null;     // { id, side, price }
    this.book = null;
    this.disabled = false;

    listeners.add((d) => this._render(d));
    backend.on('order-result', (r) => this._onResult(r));
    backend.on('fill', (f) => this._onFill(f));
    backend.on('order-cancelled', (c) => {
      if (this.order && c.orderId === this.order.id && c.success) { this.order = null; this._buttons(); this._say('Order cancelled.'); }
    });
    backend.on('orders-reset', () => { this.order = null; this._buttons(); });
    for (const b of this.buttons) b.addEventListener('click', () => this._click(b.dataset.side));
    this._buttons();
  }

  disable(message) {
    this.disabled = true;
    this.buttons.forEach((b) => { b.disabled = true; });
    this._say(message);
  }

  _say(text) { this.status.textContent = text; }

  _buttons() {
    const [buy, sell] = this.buttons;
    if (this.order) {
      buy.textContent = 'Cancel my order';
      buy.dataset.side = 'cancel';
      sell.hidden = true;
    } else {
      buy.textContent = `Bid ${QTY} BTC`;
      buy.dataset.side = 'buy';
      sell.hidden = false;
    }
    if (this.disabled) this.buttons.forEach((b) => { b.disabled = true; });
  }

  _click(side) {
    if (this.disabled) return;
    if (side === 'cancel') {
      if (this.order) this.backend.emit('cancel-order', { orderId: this.order.id });
      return;
    }
    if (!this.book || !this.book.bids.length || !this.book.asks.length) { this._say('Waiting for the market…'); return; }
    const price = side === 'buy' ? this.book.bids[0].price : this.book.asks[0].price;
    this.pendingSide = side;
    this.backend.emit('place-order', { side, type: 'limit', price, quantity: QTY });
  }

  _onResult(r) {
    if (!r.success) { this._say(`Not placed: ${r.error}.`); return; }
    const o = r.order;
    if (o.status === 'filled') { this._say(`Filled at once: ${QTY} BTC at $${px(o.price)}.`); return; }
    if (o.status === 'open' || o.status === 'partial') {
      this.order = { id: o.id, side: o.side, price: o.price };
      this._buttons();
      this._say(`Your ${o.side === 'buy' ? 'bid' : 'offer'} is resting at $${px(o.price)}. Waiting for its turn in the queue…`);
    }
  }

  _onFill(f) {
    if (!this.order || f.orderId !== this.order.id) return;
    this._say(`Filled: ${qty(f.quantity)} BTC at $${px(f.price)}. A real trade on Binance reached your place in the queue.`);
    this.order = null;
    this._buttons();
  }

  _render(d) {
    this.book = d;
    if (!d.bids || !d.asks) return;
    const asks = d.asks.slice(0, 5).reverse();
    const bids = d.bids.slice(0, 5);
    const max = Math.max(...asks.map((l) => l.quantity), ...bids.map((l) => l.quantity), 1e-9);
    const mine = this.order && d.simulatedOrders ? d.simulatedOrders.find((o) => o.id === this.order.id) : null;
    const row = (l) => {
      const isMine = mine && Math.abs(l.price - mine.price) < 1e-9;
      return `<div class="mb-row${isMine ? ' mine' : ''}"><i style="width:${(l.quantity / max * 100).toFixed(1)}%"></i><span>${px(l.price)}</span><span>${qty(l.quantity)}</span></div>`;
    };
    this.asksEl.innerHTML = asks.map(row).join('');
    this.bidsEl.innerHTML = bids.map(row).join('');
    if (d.midPrice) this.midEl.textContent = `$${px(d.midPrice)}  ·  spread $${px(d.spread ?? 0)}`;
    if (mine && mine.queueAhead != null) {
      this._say(`Your ${mine.side === 'buy' ? 'bid' : 'offer'} at $${px(mine.price)}: ${qty(mine.queueAhead)} BTC ahead of you in the queue.`);
    }
  }
}
