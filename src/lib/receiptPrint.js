function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openReceiptPrintWindow({
  payment,
  clinicName = 'HealNari Clinic',
  collectedBy = 'Clinic Front Desk',
}) {
  if (!payment) return;
  const amount = Number(payment.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const paidDate = payment.created_at
    ? new Date(payment.created_at).toLocaleString('en-IN')
    : new Date().toLocaleString('en-IN');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Payment Receipt - ${esc(payment.patientName || 'Patient')}</title>
  <style>
    @page { size: A5 landscape; margin: 12mm; }
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #26352F; margin: 0; background: #fff; }
    .card { max-width: 660px; margin: 0 auto; border: 1px solid #E5E9E3; border-radius: 14px; overflow: hidden; }
    .top { background: #244C40; color: #fff; padding: 18px 24px; display: flex; justify-content: space-between; align-items: center; }
    .top h1 { margin: 0; font-size: 18px; }
    .top p { margin: 3px 0 0; font-size: 11px; color: #D8E6DF; }
    .pill { background: rgba(255,255,255,0.16); padding: 5px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .grid { background: #F6F4EC; padding: 14px 24px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 20px; font-size: 12px; border-bottom: 1px solid #E5E9E3; }
    .grid span { color: #58685F; }
    .body { padding: 18px 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; padding: 8px 10px; background: #FCFBF8; border-bottom: 1px solid #E5E9E3; font-size: 11px; color: #244C40; text-transform: uppercase; }
    td { padding: 10px; border-bottom: 1px solid #F0EFE9; }
    .num { text-align: right; font-weight: 700; }
    .total { margin-top: 14px; background: #EBF1EE; border: 1px solid #C8D9CE; border-radius: 10px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; }
    .total strong { font-size: 18px; color: #244C40; }
    .foot { padding: 12px 24px 16px; display: flex; justify-content: space-between; font-size: 11px; color: #58685F; border-top: 1px solid #E5E9E3; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div>
        <h1>${esc(clinicName)}</h1>
        <p>Official Payment Receipt &bull; Ref #${esc(String(payment.id || '').slice(0, 8).toUpperCase())}</p>
      </div>
      <div class="pill">${esc(payment.status || 'Paid')}</div>
    </div>
    <div class="grid">
      <div><span>Patient:</span> <strong>${esc(payment.patientName || 'Patient')}</strong></div>
      <div><span>Date &amp; Time:</span> <strong>${esc(paidDate)}</strong></div>
      <div><span>Payment Method:</span> <strong>${esc(payment.method || 'Online')}</strong></div>
      <div><span>Transaction Ref:</span> <strong>${esc(payment.txn_ref || '—')}</strong></div>
    </div>
    <div class="body">
      <table>
        <thead><tr><th>Description</th><th class="num">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td>${esc(payment.service || payment.category || 'Clinic Consultation')}</td>
            <td class="num">₹${esc(amount)}</td>
          </tr>
        </tbody>
      </table>
      <div class="total">
        <span>Total Amount (${esc(payment.status || 'Paid')})</span>
        <strong>₹${esc(amount)}</strong>
      </div>
    </div>
    <div class="foot">
      <span>Recorded by: ${esc(collectedBy)}</span>
      <span>Thank you for choosing HealNari</span>
    </div>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'noopener,noreferrer,width=780,height=560');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
