import { formatCurrency } from './currency.js';

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

/**
 * Opens a clean A4-formatted Salary Slip print/PDF preview window
 * styled in HealNari's Premium Clinical palette (#244C40 / #F6F4EC).
 */
export function openPayslipPrintWindow({ payroll, staff, clinicName = 'HealNari Partner Clinic' }) {
  if (!payroll) return;
  const currency = payroll.salary_currency || staff?.salary_currency || 'INR';
  const fmt = (val) => formatCurrency(Number(val || 0), currency);

  const grossEarnings =
    Number(payroll.base_salary || 0) +
    Number(payroll.allowances || 0) +
    Number(payroll.bonus || 0) +
    Number(payroll.overtime_pay || 0);

  const totalDeductions =
    Number(payroll.deductions || 0) + Number(payroll.loss_of_pay_deduction || 0);

  const periodLabel = (() => {
    const [yr, mo] = String(payroll.pay_period || '').split('-');
    if (!yr || !mo) return payroll.pay_period || '';
    const d = new Date(Number(yr), Number(mo) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  })();

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Salary Slip - ${escapeHtml(staff?.name || payroll.staffName || 'Employee')} (${escapeHtml(periodLabel)})</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #26352F; background: #fff; margin: 0; padding: 24px; line-height: 1.5; }
    .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #E5E9E3; border-radius: 16px; overflow: hidden; }
    .header { background: #244C40; color: #fff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .sub { font-size: 12px; color: #C8D9CE; margin-top: 2px; }
    .badge { background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.22); padding: 6px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .body { padding: 24px 28px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 24px; background: #F6F4EC; border: 1px solid #E5E9E3; border-radius: 12px; padding: 16px 20px; margin-bottom: 20px; font-size: 13px; }
    .kv-label { font-size: 11px; font-weight: 700; color: #58685F; text-transform: uppercase; letter-spacing: 0.04em; }
    .kv-val { font-weight: 700; color: #26352F; margin-top: 2px; }
    .attendance { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 20px; }
    .att-box { border: 1px solid #E5E9E3; border-radius: 10px; padding: 10px; text-align: center; }
    .att-num { font-size: 16px; font-weight: 800; color: #244C40; }
    .att-lbl { font-size: 10px; font-weight: 700; color: #58685F; text-transform: uppercase; margin-top: 2px; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #E5E9E3; border-radius: 10px; overflow: hidden; }
    th { background: #F2F6F4; color: #244C40; text-align: left; padding: 10px 14px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #E5E9E3; }
    td { padding: 10px 14px; border-bottom: 1px solid #F0EFE9; }
    tr:last-child td { border-bottom: none; font-weight: 800; background: #FCFBF8; }
    .amt { text-align: right; font-variant-numeric: tabular-nums; }
    .net-box { background: #EBF1EE; border: 1px solid #C8D9CE; border-radius: 12px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; }
    .net-label { font-size: 12px; font-weight: 700; color: #244C40; text-transform: uppercase; letter-spacing: 0.05em; }
    .net-val { font-size: 24px; font-weight: 900; color: #244C40; }
    .footer { margin-top: 20px; padding-top: 14px; border-top: 1px dashed #E5E9E3; display: flex; justify-content: space-between; font-size: 11px; color: #58685F; }
    .actions { text-align: center; margin-bottom: 16px; }
    .print-btn { background: #244C40; color: #fff; border: 0; padding: 10px 20px; border-radius: 10px; font-weight: 700; cursor: pointer; font-size: 13px; }
    @media print { .actions { display: none; } body { padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="actions">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">HealNari Clinic HRMS</div>
        <div class="sub">${escapeHtml(clinicName)} &bull; Salary Statement</div>
      </div>
      <div class="badge">${escapeHtml(periodLabel)} &bull; ${escapeHtml(payroll.status || 'Draft')}</div>
    </div>
    <div class="body">
      <div class="grid">
        <div><div class="kv-label">Employee Name</div><div class="kv-val">${escapeHtml(staff?.name || payroll.staffName || '—')}</div></div>
        <div><div class="kv-label">Employee Code</div><div class="kv-val">${escapeHtml(staff?.employee_code || '—')}</div></div>
        <div><div class="kv-label">Designation &amp; Dept</div><div class="kv-val">${escapeHtml(staff?.role || '—')} (${escapeHtml(staff?.department || 'Clinic')})</div></div>
        <div><div class="kv-label">Work Schedule</div><div class="kv-val">${escapeHtml(staff?.shift || 'Standard')}</div></div>
        <div><div class="kv-label">Payment Mode</div><div class="kv-val">${escapeHtml(payroll.payment_method || (staff?.upi_id ? 'UPI' : 'Bank Transfer'))}</div></div>
        <div><div class="kv-label">Transaction / Ref #</div><div class="kv-val">${escapeHtml(payroll.payment_reference || 'Pending Disbursement')}</div></div>
      </div>

      <div class="attendance">
        <div class="att-box"><div class="att-num">${Number(payroll.working_days_in_month || 0)}</div><div class="att-lbl">Month Days</div></div>
        <div class="att-box"><div class="att-num">${Number(payroll.present_days || 0)}</div><div class="att-lbl">Present</div></div>
        <div class="att-box"><div class="att-num">${Number(payroll.half_days || 0)}</div><div class="att-lbl">Half Days</div></div>
        <div class="att-box"><div class="att-num">${Number(payroll.leave_days || 0)}</div><div class="att-lbl">Paid Leave</div></div>
        <div class="att-box"><div class="att-num">${Number(payroll.absent_days || 0)}</div><div class="att-lbl">Absent / LOP</div></div>
      </div>

      <div class="cols">
        <table>
          <thead><tr><th>Earnings</th><th class="amt">Amount</th></tr></thead>
          <tbody>
            <tr><td>Base Salary</td><td class="amt">${escapeHtml(fmt(payroll.base_salary))}</td></tr>
            <tr><td>Allowances</td><td class="amt">${escapeHtml(fmt(payroll.allowances))}</td></tr>
            <tr><td>Overtime (${Number(payroll.overtime_hours || 0)} hrs)</td><td class="amt">${escapeHtml(fmt(payroll.overtime_pay))}</td></tr>
            <tr><td>Performance / Bonus</td><td class="amt">${escapeHtml(fmt(payroll.bonus))}</td></tr>
            <tr><td>Gross Earnings</td><td class="amt">${escapeHtml(fmt(grossEarnings))}</td></tr>
          </tbody>
        </table>

        <table>
          <thead><tr><th>Deductions</th><th class="amt">Amount</th></tr></thead>
          <tbody>
            <tr><td>Standard Deductions</td><td class="amt">${escapeHtml(fmt(payroll.deductions))}</td></tr>
            <tr><td>Loss of Pay (Absent Days)</td><td class="amt">${escapeHtml(fmt(payroll.loss_of_pay_deduction))}</td></tr>
            <tr><td>Total Deductions</td><td class="amt">${escapeHtml(fmt(totalDeductions))}</td></tr>
          </tbody>
        </table>
      </div>

      <div class="net-box">
        <div>
          <div class="net-label">Net Payable Salary</div>
          <div style="font-size:12px;color:#58685F;">${payroll.paid_at ? `Paid on ${new Date(payroll.paid_at).toLocaleDateString('en-IN')}` : 'Generated by HealNari Clinic HRMS'}</div>
        </div>
        <div class="net-val">${escapeHtml(fmt(payroll.net_salary))}</div>
      </div>

      <div class="footer">
        <span>System-generated payslip via HealNari HRMS</span>
        <span>${escapeHtml(payroll.notes || 'Confidential Compensation Record')}</span>
      </div>
    </div>
  </div>
</body>
</html>`;

  const w = window.open('', '_blank', 'noopener,noreferrer,width=880,height=920');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
