/** Delivery % context — honest unavailable slot.
 *  Source investigation (12 Dec 2026): delivery quantity/% originates in
 *  NSE's security-wise delivery position file. NSE website terms prohibit
 *  copying/redistributing its data without prior written permission, and
 *  free aggregators that republish it state they hold no exchange licence
 *  and cannot grant redistribution rights (personal/research use only).
 *  This app is publicly hosted, so integrating any of those would breach
 *  terms. Until a licensed feed is chosen by the owner, show this slot. */
export default function DeliveryContext() {
  return <section className="delivery-context" aria-labelledby="delivery-title">
    <div className="watch-alerts-head">
      <h3 id="delivery-title">Delivery percentage</h3>
      <span>Not shown — no licensed free source</span>
    </div>
    <p>
      Delivery % (share of traded quantity actually delivered to demat accounts) is an
      end-of-day exchange figure. We checked for a source we may legally republish:
      NSE's terms prohibit redistributing its data without prior written permission,
      and the free aggregators that carry delivery data hold no exchange licence and
      restrict use to personal research. Rather than scrape against those terms or
      invent numbers, this panel stays empty until a licensed feed is chosen.
    </p>
    <p>
      Meanwhile, check any stock's delivery position on the official exchange site:{" "}
      <a href="https://www.nseindia.com/report-detail/eq_security" target="_blank" rel="noreferrer">NSE security-wise delivery position ↗</a>
      {" "}· High delivery % alongside rising price is often read as committed buying;
      high delivery % on a falling price can mean committed selling. It is context, never a conclusion.
    </p>
  </section>;
}
