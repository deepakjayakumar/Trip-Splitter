// Money is stored as integer paise so splits add up exactly.

function parseAmountToPaise(value) {
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [rupees, fraction = ""] = cleaned.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || paise <= 0) return null;
  return paise;
}

function formatMoney(paise) {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}₹${rupees.toLocaleString("en-IN")}.${fraction}`;
}

// Extra paise from a remainder go to the earliest people so shares sum to the total.
function splitPaise(totalPaise, count) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0 || !Number.isInteger(count) || count <= 0) {
    throw new Error("Cannot split this amount");
  }
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

function computeBalances(people, expenses) {
  const rows = people.map((person) => ({
    id: person.id,
    paid: 0,
    share: 0,
    net: 0,
  }));
  const byId = new Map(rows.map((row) => [row.id, row]));

  for (const expense of expenses) {
    if (!byId.has(expense.paidBy)) continue;
    const participants = expense.splitAmong.filter((id) => byId.has(id));
    if (participants.length === 0) continue;
    const shares = splitPaise(expense.amount, participants.length);
    byId.get(expense.paidBy).paid += expense.amount;
    participants.forEach((id, index) => {
      byId.get(id).share += shares[index];
    });
  }

  for (const row of rows) row.net = row.paid - row.share;
  return rows;
}

// Greedy settlement: largest debtor pays the largest creditor until everyone is at zero.
function settle(rows) {
  const debtors = rows
    .filter((row) => row.net < 0)
    .map((row) => ({ id: row.id, amount: -row.net }))
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const creditors = rows
    .filter((row) => row.net > 0)
    .map((row) => ({ id: row.id, amount: row.net }))
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const transfers = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const pay = Math.min(debtors[debtorIndex].amount, creditors[creditorIndex].amount);
    if (pay > 0) {
      transfers.push({
        fromId: debtors[debtorIndex].id,
        toId: creditors[creditorIndex].id,
        amount: pay,
      });
    }
    debtors[debtorIndex].amount -= pay;
    creditors[creditorIndex].amount -= pay;
    if (debtors[debtorIndex].amount === 0) debtorIndex += 1;
    if (creditors[creditorIndex].amount === 0) creditorIndex += 1;
  }

  return transfers;
}
