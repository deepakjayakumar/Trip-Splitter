const STORAGE_KEY = "trip-splitter-v1";
const PALETTE = ["#8f3418", "#1e4a3e", "#c8892d", "#3d4f8a", "#8a3d55", "#3f6b4a"];

let state = load();
let draft = null;
let errors = { trip: "", people: "", expense: "" };

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
    if (!saved || !Array.isArray(saved.trips)) return { trips: [], selectedId: null };
    return { trips: saved.trips, selectedId: saved.selectedId ?? null };
  } catch {
    return { trips: [], selectedId: null };
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid() {
  return crypto.randomUUID();
}

function currentTrip() {
  return state.trips.find((trip) => trip.id === state.selectedId) ?? null;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function colorFor(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function personName(trip, id) {
  return trip.people.find((person) => person.id === id)?.name ?? "Someone";
}

function captureDraft() {
  const form = document.getElementById("expense-form");
  if (!form || !state.selectedId) return;
  draft = {
    tripId: state.selectedId,
    title: form.title.value,
    amount: form.amount.value,
    paidBy: form.paidBy.value,
    mode: form.splitMode.value,
    selected: [...form.querySelectorAll('input[name="share"]:checked')].map((input) => input.value),
  };
}

function currentDraft() {
  if (!draft || draft.tripId !== state.selectedId) return null;
  return draft;
}

function render({ keepDraft = true, focus } = {}) {
  if (keepDraft) captureDraft();
  else draft = null;
  renderTripList();
  renderWorkspace();
  syncPickerVisibility();
  updatePreview();
  document.getElementById("trip-error").textContent = errors.trip;
  if (focus) document.querySelector(focus)?.focus();
}

function renderTripList() {
  const list = document.getElementById("trip-list");
  if (state.trips.length === 0) {
    list.innerHTML = '<li class="empty-note">No trips yet.</li>';
    return;
  }
  list.innerHTML = state.trips
    .map((trip) => {
      const current = trip.id === state.selectedId;
      const detail = `${trip.people.length} people · ${trip.expenses.length} expenses`;
      return `<li>
        <button type="button" class="trip-item" data-select-trip="${trip.id}" ${current ? 'aria-current="true"' : ""}>
          <strong>${escapeHtml(trip.name)}</strong>
          <span>${detail}</span>
        </button>
      </li>`;
    })
    .join("");
}

function renderWorkspace() {
  const workspace = document.getElementById("workspace");
  const trip = currentTrip();
  if (!trip) {
    workspace.innerHTML = `<section class="empty">
      <h2>Start with a trip</h2>
      <p>Name the trip, add the people who went, then record each expense and how you want to split it.</p>
    </section>`;
    return;
  }

  const saved = currentDraft();
  const mode = saved?.mode === "pick" ? "pick" : "all";
    const people = trip.people
    .map((person) => {
      return `<li class="chip">
        <span class="dot" style="background:${colorFor(person.id)}"></span>
        <span>${escapeHtml(person.name)}</span>
        <button type="button" data-remove-person="${person.id}" aria-label="Remove ${escapeHtml(person.name)}">×</button>
      </li>`;
    })
    .join("");

  const expenseForm = trip.people.length
    ? `<form id="expense-form" class="expense-form">
        <div class="field-grid">
          <label class="field"><span>What was it?</span>
            <input name="title" type="text" maxlength="80" placeholder="Dinner" required autocomplete="off" value="${escapeHtml(saved?.title || "")}" />
          </label>
          <label class="field"><span>Amount</span>
            <input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" required value="${escapeHtml(saved?.amount || "")}" />
          </label>
          <label class="field"><span>Paid by</span>
            <select name="paidBy" required>
              ${trip.people
                .map((person) => `<option value="${person.id}" ${saved?.paidBy === person.id ? "selected" : ""}>${escapeHtml(person.name)}</option>`)
                .join("")}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>How should this be split?</legend>
          <label class="choice"><input type="radio" name="splitMode" value="all" ${mode === "all" ? "checked" : ""} /> Equally among everyone</label>
          <label class="choice"><input type="radio" name="splitMode" value="pick" ${mode === "pick" ? "checked" : ""} /> Choose who shares it</label>
          <div id="share-picker" class="share-picker" ${mode === "pick" ? "" : "hidden"}>
            ${trip.people
              .map((person) => {
                const checked = saved?.selected?.includes(person.id) ? "checked" : "";
                return `<label class="share-option"><input type="checkbox" name="share" value="${person.id}" ${checked} /> ${escapeHtml(person.name)}</label>`;
              })
              .join("")}
          </div>
        </fieldset>
        <p id="split-preview" class="preview"></p>
        <p id="expense-error" class="error" role="alert">${escapeHtml(errors.expense)}</p>
        <div class="form-actions"><button type="submit">Add expense</button></div>
      </form>`
    : `<p class="empty-note">Add at least one person before recording an expense.</p>`;

  const expenses = [...trip.expenses].reverse().map((expense) => {
    const everyone = expense.splitAmong.length === trip.people.length && trip.people.every((person) => expense.splitAmong.includes(person.id));
    const splitText = everyone
      ? `Split equally among everyone (${expense.splitAmong.length})`
      : `Split equally among ${expense.splitAmong.map((id) => personName(trip, id)).join(", ")}`;
    return `<li class="expense">
      <div>
        <strong>${escapeHtml(expense.title)}</strong>
        <p>Paid by ${escapeHtml(personName(trip, expense.paidBy))}. ${escapeHtml(splitText)}.</p>
      </div>
      <div class="amount">${formatMoney(expense.amount)}</div>
      <button type="button" class="ghost" data-delete-expense="${expense.id}">Remove</button>
    </li>`;
  }).join("");

  workspace.innerHTML = `
    <div class="trip-head">
      <div>
        <h2>${escapeHtml(trip.name)}</h2>
        <p class="trip-meta">${trip.people.length} people · ${trip.expenses.length} expenses</p>
      </div>
      <button type="button" class="ghost" data-delete-trip="${trip.id}">Delete trip</button>
    </div>
    <div class="workspace-grid">
      <div class="stack">
        <section class="card">
          <h3>People</h3>
          <form id="person-form" class="person-form">
            <label for="person-name">Add someone on this trip</label>
            <div class="row">
              <input id="person-name" name="name" type="text" maxlength="40" placeholder="Ananya" required autocomplete="off" />
              <button type="submit">Add</button>
            </div>
            <p id="person-error" class="error" role="alert">${escapeHtml(errors.people)}</p>
          </form>
          ${people ? `<ul class="chips">${people}</ul>` : `<p class="empty-note">Nobody yet. Add each person who might pay or share a cost.</p>`}
        </section>
        <section class="card">
          <h3>Expenses</h3>
          ${expenseForm}
          ${expenses ? `<ul class="expense-list">${expenses}</ul>` : `<p class="empty-note">No expenses yet.</p>`}
        </section>
      </div>
      ${renderSummary(trip)}
    </div>`;
}

function renderSummary(trip) {
  const rows = computeBalances(trip.people, trip.expenses);
  const transfers = settle(rows);
  const name = (id) => personName(trip, id);

  let lead;
  if (trip.expenses.length === 0) lead = `<p class="empty-note">Add an expense to see who owes whom.</p>`;
  else if (transfers.length === 0) lead = `<p class="empty-note">Everyone is square. Nobody owes anything.</p>`;
  else {
    lead = `<p class="empty-note">Shortest way to settle this trip.</p><ul class="transfers">${transfers
      .map((transfer) => `<li class="transfer">
          <p><strong>${escapeHtml(name(transfer.fromId))}</strong> owes <strong>${escapeHtml(name(transfer.toId))}</strong></p>
          <p class="sum">${formatMoney(transfer.amount)}</p>
        </li>`)
      .join("")}</ul>`;
  }

  const table = trip.people.length
    ? `<p class="section-label">Balances</p>
      <table class="balances">
        <thead><tr><th>Person</th><th>Paid</th><th>Share</th><th>Balance</th></tr></thead>
        <tbody>
          ${rows
            .map((row) => {
              const phrase = row.net > 0 ? `gets back ${formatMoney(row.net)}` : row.net < 0 ? `owes ${formatMoney(-row.net)}` : "settled";
              const klass = row.net > 0 ? "pos" : row.net < 0 ? "neg" : "";
              return `<tr>
                <td>${escapeHtml(name(row.id))}</td>
                <td>${formatMoney(row.paid)}</td>
                <td>${formatMoney(row.share)}</td>
                <td class="${klass}">${escapeHtml(phrase)}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>`
    : "";

  return `<aside class="card summary-card">
    <h3>Who owes whom</h3>
    ${lead}
    ${table}
  </aside>`;
}

function syncPickerVisibility() {
  const form = document.getElementById("expense-form");
  if (!form) return;
  const pick = form.splitMode.value === "pick";
  form.querySelector("#share-picker").hidden = !pick;
  if (!pick) return;
  const boxes = [...form.querySelectorAll('input[name="share"]')];
  if (boxes.length && !boxes.some((box) => box.checked)) {
    boxes.forEach((box) => {
      box.checked = true;
    });
  }
}

function updatePreview() {
  const preview = document.getElementById("split-preview");
  const form = document.getElementById("expense-form");
  const trip = currentTrip();
  if (!preview || !form || !trip) return;
  const amount = parseAmountToPaise(form.amount.value);
  const pick = form.splitMode.value === "pick";
  const count = pick
    ? form.querySelectorAll('input[name="share"]:checked').length
    : trip.people.length;
  if (amount == null || count === 0) {
    preview.textContent = pick
      ? "Choose at least one person. Their shares will be equal."
      : "Each person on the trip will take an equal share.";
    return;
  }
  const shares = splitPaise(amount, count);
  const unique = [...new Set(shares)];
  const each = unique.length === 1
    ? `${formatMoney(unique[0])} each`
    : `${formatMoney(unique[unique.length - 1])} or ${formatMoney(unique[0])} each, so the total matches`;
  preview.textContent = pick
    ? `Equal split across ${count} selected ${count === 1 ? "person" : "people"}: ${each}.`
    : `Equal split across everyone (${count}): ${each}.`;
}

function addTrip(form) {
  const name = form.name.value.trim().replace(/\s+/g, " ");
  if (!name) {
    errors.trip = "Enter a trip name.";
    render();
    return;
  }
  const trip = { id: uid(), name, createdAt: Date.now(), people: [], expenses: [] };
  state.trips.unshift(trip);
  state.selectedId = trip.id;
  errors = { trip: "", people: "", expense: "" };
  form.reset();
  save();
  render({ keepDraft: false, focus: "#person-name" });
}

function addPerson(form) {
  const trip = currentTrip();
  const name = form.name.value.trim().replace(/\s+/g, " ");
  errors.people = "";
  if (!trip || !name) {
    errors.people = "Enter a name.";
    render();
    return;
  }
  if (trip.people.some((person) => person.name.toLowerCase() === name.toLowerCase())) {
    errors.people = "That name is already on this trip.";
    render();
    return;
  }
  trip.people.push({ id: uid(), name });
  save();
  render({ focus: "#person-name" });
}

function addExpense(form) {
  const trip = currentTrip();
  errors.expense = "";
  if (!trip || trip.people.length === 0) {
    errors.expense = "Add at least one person before recording an expense.";
    render();
    return;
  }
  const title = form.title.value.trim().replace(/\s+/g, " ");
  const amount = parseAmountToPaise(form.amount.value);
  const paidBy = form.paidBy.value;
  const pick = form.splitMode.value === "pick";
  const splitAmong = pick
    ? [...form.querySelectorAll('input[name="share"]:checked')].map((input) => input.value)
    : trip.people.map((person) => person.id);

  if (!title) errors.expense = "Enter what this expense was for.";
  else if (amount == null) errors.expense = "Enter an amount greater than zero, with at most two decimal places.";
  else if (!trip.people.some((person) => person.id === paidBy)) errors.expense = "Choose who paid.";
  else if (splitAmong.length === 0) errors.expense = "Choose at least one person to split this with.";

  if (errors.expense) {
    render();
    return;
  }

  trip.expenses.push({
    id: uid(),
    title,
    amount,
    paidBy,
    splitAmong,
    createdAt: Date.now(),
  });
  save();
  render({ keepDraft: false, focus: '#expense-form [name="title"]' });
}

function removePerson(id) {
  const trip = currentTrip();
  if (!trip) return;
  const used = trip.expenses.some((expense) => expense.paidBy === id || expense.splitAmong.includes(id));
  if (used) {
    errors.people = "This person is part of an expense. Remove those expenses first.";
    render();
    return;
  }
  errors.people = "";
  trip.people = trip.people.filter((person) => person.id !== id);
  save();
  render();
}

function deleteExpense(id) {
  const trip = currentTrip();
  if (!trip) return;
  trip.expenses = trip.expenses.filter((expense) => expense.id !== id);
  errors.people = "";
  save();
  render();
}

function deleteTrip(id) {
  const trip = state.trips.find((item) => item.id === id);
  if (!trip) return;
  if (!confirm(`Delete ${trip.name}? Expenses on this trip will be removed.`)) return;
  state.trips = state.trips.filter((item) => item.id !== id);
  if (state.selectedId === id) state.selectedId = state.trips[0]?.id ?? null;
  errors = { trip: "", people: "", expense: "" };
  save();
  render({ keepDraft: false });
}

function init() {
  if (state.selectedId && !currentTrip()) state.selectedId = state.trips[0]?.id ?? null;

  document.body.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === "new-trip-form") {
      event.preventDefault();
      addTrip(form);
    } else if (form.id === "person-form") {
      event.preventDefault();
      addPerson(form);
    } else if (form.id === "expense-form") {
      event.preventDefault();
      addExpense(form);
    }
  });

  document.body.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const select = target.closest("[data-select-trip]");
    if (select) {
      state.selectedId = select.dataset.selectTrip;
      errors.people = "";
      errors.expense = "";
      save();
      render({ keepDraft: false });
      return;
    }
    const remove = target.closest("[data-remove-person]");
    if (remove) {
      removePerson(remove.dataset.removePerson);
      return;
    }
    const expense = target.closest("[data-delete-expense]");
    if (expense) {
      deleteExpense(expense.dataset.deleteExpense);
      return;
    }
    const trip = target.closest("[data-delete-trip]");
    if (trip) deleteTrip(trip.dataset.deleteTrip);
  });

  document.body.addEventListener("input", (event) => {
    if (event.target instanceof Element && event.target.closest("#expense-form")) updatePreview();
  });

  document.body.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.name === "splitMode" || target.name === "share") {
      syncPickerVisibility();
      updatePreview();
    }
  });

  render({ keepDraft: false });
}

init();
