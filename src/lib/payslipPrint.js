function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(amount, currency = 'INR') {
  const num = Number(amount || 0);
  const symbol = currency === 'USD' ? '$' : '₹';
  return `${symbol}${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function openPayslipPrintWindow({ payroll, staff, clinicName = 'HealNari Clinic' }) {
  if (!payroll || !staff) return;
  const currency = payroll.salary_currency || staff.salary_currency || 'INR';
  const gross =
    Number(payroll.base_salary || 0) +
    Number(payroll.allowances || 0) +
    Number(payroll.bonus || 0) +
    Number(payroll.overtime_pay || 0);
  const totalDed =
    Number(payroll.deductions || 0) + Number(payroll.loss_of_pay_deduction || 0);

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Payslip - ${esc(staff.name)} (${esc(payroll.pay_period)})</title>
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #26352F; background: #fff; margin: 0; padding: 0; }
    .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #E5E9E3; border-radius: 14px; overflow: hidden; }
    .header { background: #244C40; color: #fff; padding: 22px 26px; display: flex; justify-content: space-between; align-items: center; }
    .header h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .header p { margin: 4px 0 0; font-size: 12px; color: #D8E6DF; }
    .badge { background: rgba(255,255,255,0.16); padding: 6px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .meta { background: #F6F4EC; padding: 16px 26px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 24px; border-bottom: 1px solid #E5E9E3; font-size: 12px; }
    .meta div span { color: #58685F; display: inline-block; min-width: 115px; }
    .meta div strong { color: #26352F; }
    .body { padding: 22px 26px; }
    .att-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 18px; }
    .att-box { border: 1px solid #E5E9E3; border-radius: 10px; padding: 10px; text-align: center; background: #FCFBF8; }
    .att-box p { margin: 0; font-size: 10px; color: #58685F; text-transform: uppercase; font-weight: 700; }
    .att-box h4 { margin: 4px 0 0; font-size: 15px; color: #244C40; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th { text-align: left; padding: 10px 12px; background: #F6F4EC; color: #244C40; border-bottom: 1px solid #E5E9E3; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    td { padding: 10px 12px; border-bottom: 1px solid #F0EFE9; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .net-box { margin-top: 18px; background: #EBF1EE; border: 1px solid #C8D9CE; border-radius: 12px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; }
    .net-box p { margin: 0; font-size: 12px; color: #244C40; font-weight: 600; }
    .net-box h2 { margin: 0; font-size: 22px; color: #244C40; }
    .footer { padding: 18px 26px 24px; display: flex; justify-content: space-between; align-items: flex-end; font-size: 11px; color: #58685F; border-top: 1px solid #E5E9E3; }
    .sig { border-top: 1px solid #718078; padding-top: 6px; min-width: 180px; text-align: center; color: #26352F; font-weight: 600; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>${esc(clinicName)}</h1>
        <p>Employee Salary Slip &bull; Pay Period ${esc(payroll.pay_period)}</p>
      </div>
      <div class="badge">${esc(payroll.status || 'Draft')}</div>
    </div>

    <div class="meta">
      <div><span>Employee Name:</span> <strong>${esc(staff.name)}</strong></div>
      <div><span>Employee ID:</span> <strong>${esc(staff.employee_code || '—')}</strong></div>
      <div><span>Designation:</span> <strong>${esc(staff.role)}</strong></div>
      <div><span>Department:</span> <strong>${esc(staff.department || 'Clinical Support')}</strong></div>
      <div><span>Joining Date:</span> <strong>${esc(staff.joined_on || '—')}</strong></div>
      <div><span>Payment Mode:</span> <strong>${esc(payroll.payment_method || (staff.upi_id ? 'UPI' : 'Bank Transfer'))}</strong></div>
      <div><span>Bank / UPI:</span> <strong>${esc(staff.bank_name ? `${staff.bank_name} (••••${staff.bank_account_last4 || ''})` : staff.upi_id || '—')}</strong></div>
      <div><span>Reference:</span> <strong>${esc(payroll.payment_reference || '—')}</strong></div>
    </div>

    <div class="body">
      <div class="att-strip">
        <div class="att-box"><p>Working Days</p><h4>${esc(payroll.working_days_in_month ?? 26)}</h4></div>
        <div class="att-box"><p>Present</p><h4>${esc(payroll.present_days ?? 0)}</h4></div>
        <div class="att-box"><p>Half Days</p><h4>${esc(payroll.half_days ?? 0)}</h4></div>
        <div class="att-box"><p>Leaves</p><h4>${esc(payroll.leave_days ?? 0)}</h4></div>
        <div class="att-box"><p>Absent</p><h4>${esc(payroll.absent_days ?? 0)}</h4></div>
      </div>

      <table>
        <thead>
          <tr><th>Description</th><th class="num">Earnings</th><th class="num">Deductions</th></tr>
        </thead>
        <tbody>
          <tr><td>Base Salary</td><td class="num">${fmtMoney(payroll.base_salary, currency)}</td><td class="num">—</td></tr>
          <tr><td>Allowances</td><td class="num">${fmtMoney(payroll.allowances, currency)}</td><td class="num">—</td></tr>
          <tr><td>Bonus</td><td class="num">${fmtMoney(payroll.bonus, currency)}</td><td class="num">—</td></tr>
          <tr><td>Overtime Pay (${esc(payroll.overtime_hours || 0)} hrs)</td><td class="num">${fmtMoney(payroll.overtime_pay, currency)}</td><td class="num">—</td></tr>
          <tr><td>Standard / Tax Deductions</td><td class="num">—</td><td class="num">${fmtMoney(payroll.deductions, currency)}</td></tr>
          <tr><td>Loss of Pay (LOP)</td><td class="num">—</td><td class="num">${fmtMoney(payroll.loss_of_pay_deduction, currency)}</td></tr>
          <tr style="font-weight:700;background:#FCFBF8">
            <td>Totals</td>
            <td class="num">${fmtMoney(gross, currency)}</td>
            <td class="num">${fmtMoney(totalDed, currency)}</td>
          </tr>
        </tbody>
      </table>

      <div class="net-box">
        <div>
          <p>Net Salary Payable</p>
          ${payroll.notes ? `<p style="font-weight:400;margin-top:4px">${esc(payroll.notes)}</p>` : ''}
        </div>
        <h2>${fmtMoney(payroll.net_salary, currency)}</h2>
      </div>
    </div>

    <div class="footer">
      <div>Generated via HealNari Clinic HRMS &bull; Paid At: ${esc(payroll.paid_at ? String(payroll.paid_at).slice(0, 10) : 'Pending')}</div>
      <div class="sig">Authorized Signatory (${esc(clinicName)})</div>
    </div>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'noopener,noreferrer,width=900,height=720');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
