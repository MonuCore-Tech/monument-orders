// Clearly fake demo data for `npm run seed`. "Sample" surnames, 555-01xx phone
// numbers and example.com emails only. Kept free of imports so both the seed
// script (Node) and the tests (Workers runtime) can use it.

export const DEMO_OWNER = { name: "Demo Owner", email: "owner@example.com", password: "demo-password-123" };
export const DEMO_STAFF = { name: "Demo Staff", email: "staff@example.com", password: "demo-password-123" };

const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

function insert(table, row) {
  const cols = Object.keys(row);
  return `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => q(row[c])).join(", ")})`;
}

function daysAgo(today, n) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * @param {{ today: string, owner: {hash:string,salt:string,iterations:number}, staff: {hash:string,salt:string,iterations:number} }} opts
 * `today` is YYYY-MM-DD in the shop's timezone (America/Chicago).
 * @returns {string[]} SQL statements
 */
export function seedStatements({ today, owner, staff }) {
  const year = Number(today.slice(0, 4));
  const at = new Date().toISOString();
  const out = [];
  out.push(insert("shop", { id: "shop", name: "Sample Monument Co.", timezone: "America/Chicago", created_at: at }));
  const ownerId = "00000000-0000-4000-8000-000000000001";
  const staffId = "00000000-0000-4000-8000-000000000002";
  for (const [id, u, h, role] of [
    [ownerId, DEMO_OWNER, owner, "owner"],
    [staffId, DEMO_STAFF, staff, "staff"],
  ]) {
    out.push(
      insert("users", {
        id, name: u.name, email: u.email, role, password_hash: h.hash, password_salt: h.salt,
        password_iterations: h.iterations, disabled: 0, created_at: at,
      }),
    );
  }

  const customers = [
    ["Mary Sample", "(555) 010-0101", "John Sample", "Hillside Cemetery", "Sampletown", "B-12"],
    ["Robert Sampleton", "555-010-0102", "Ellen Sampleton", "Oak Grove Cemetery", "Sampletown", "Lot 44"],
    ["Linda Samplewood", "555.010.0103", "George Samplewood", "St. Example Cemetery", "Exampleville", "Sec 3, Row 7"],
    ["James Sampler", "5550100104", "Ruth Sampler", "Hillside Cemetery", "Sampletown", "C-3"],
    ["Patricia Samplesby", "(555) 010-0105", "Walter Samplesby", "Pine Ridge Cemetery", "Demo City", "Garden 2"],
    ["Michael Samplin", "555-010-0106", "Dorothy Samplin", "Oak Grove Cemetery", "Sampletown", "Lot 9"],
  ];
  const custIds = [];
  const deceasedIds = [];
  customers.forEach(([name, phone, dname, cem, city, lot], i) => {
    const id = `00000000-0000-4000-8001-00000000000${i + 1}`;
    const did = `00000000-0000-4000-8002-00000000000${i + 1}`;
    custIds.push(id);
    deceasedIds.push(did);
    out.push(
      insert("customers", {
        id, name, phone, phone_digits: phone.replace(/\D/g, ""),
        email: `${name.split(" ")[0].toLowerCase()}@example.com`,
        address: `${100 + i * 11} Example Street, Sampletown`, notes: "Demo customer.", created_at: at,
      }),
    );
    out.push(
      insert("deceased", {
        id: did, customer_id: id, name: dname, birth_date: `19${30 + i * 4}-0${(i % 9) + 1}-1${i}`,
        death_date: daysAgo(today, 30 + i * 20), cemetery_name: cem, cemetery_city: city, cemetery_section_lot: lot,
      }),
    );
  });

  // [customer index, status, product, color, size, total, payments [[amount, method, deposit, daysAgo]], approval, age in days]
  const orders = [
    [0, "new", "Upright", "Jet Black", "3-0 x 0-8 x 2-0", 520000, [], "pending", 1],
    [1, "design", "Slant", "Georgia Gray", "2-0 x 0-10 x 1-4", 245000, [[50000, "check", 1, 5]], "not_needed", 6],
    [2, "proof_sent", "Flat marker", "India Red", "2-0 x 1-0 x 0-4", 135000, [[40000, "card", 1, 12]], "pending", 14],
    [3, "proof_sent", "Bevel", "Barre Gray", "2-0 x 1-0 x 0-6", 98000, [], "pending", 9],
    [4, "proof_approved", "Upright", "Mahogany", "3-6 x 0-8 x 2-4", 610000, [[200000, "check", 1, 20]], "approved", 22],
    [5, "stone_ordered", "Bench", "Jet Black", "4-0 x 1-4 x 1-6", 380000, [[150000, "card", 1, 30]], "approved", 33],
    [0, "in_production", "Vase", "Jet Black", "0-6 x 0-6 x 0-10", 45000, [[45000, "cash", 0, 40]], "not_needed", 41],
    [1, "ready_to_set", "Upright", "Georgia Gray", "3-0 x 0-6 x 2-0", 410000, [[100000, "check", 1, 60], [200000, "check", 0, 25]], "approved", 62],
    [2, "installed", "Final date / Inscription", "India Red", "", 35000, [], "not_needed", 70],
    [3, "complete", "Slant", "Barre Gray", "2-0 x 0-10 x 1-4", 260000, [[100000, "check", 1, 90], [160000, "card", 0, 45]], "approved", 95],
  ];
  orders.forEach(([ci, status, product, color, size, total, pays, approval, age], i) => {
    const id = `00000000-0000-4000-8003-0000000000${String(i + 1).padStart(2, "0")}`;
    const number = `${year}-${String(i + 1).padStart(4, "0")}`;
    out.push(
      insert("orders", {
        id, number, customer_id: custIds[ci], deceased_id: deceasedIds[ci], order_date: daysAgo(today, age),
        salesperson_id: i % 2 ? staffId : ownerId, product_type: product, granite_color: color, size: size || null,
        design_notes: "Demo order. Name and dates in V-sunk letters, rose emblem.", status, cemetery_approval: approval,
        total_cents: total, created_at: at, updated_at: at,
      }),
    );
    out.push(insert("activity", { id: `demo-activity-${i + 1}`, order_id: id, user_id: ownerId, at, kind: "created", new_value: "New" }));
    pays.forEach(([amount, method, deposit, ago], j) => {
      out.push(
        insert("payments", {
          id: `demo-payment-${i + 1}-${j + 1}`, order_id: id, paid_on: daysAgo(today, ago),
          amount_cents: amount, method, is_deposit: deposit,
        }),
      );
    });
  });
  out.push(insert("order_counters", { year, last_number: orders.length }));
  return out;
}
