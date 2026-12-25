// Demo data matching the UI mockups (December 2026, Asia/Kolkata).
// Hard-coded so the totals come out exactly the same every time.

export const DEMO_TIMEZONE = "Asia/Kolkata";

/** [date YYYY-MM-DD, time HH:MM (Asia/Kolkata), category name, amount in the main unit, note] */
export type DemoPayment = readonly [string, string, string, number, string];

export const DEMO_PAYMENTS: readonly DemoPayment[] = [
  // ---- November 2026 (12 payments) ----
  ["2026-11-01", "10:15", "Rent", 18000, "November rent"],
  ["2026-11-02", "18:40", "Groceries", 1340, "Weekly groceries"],
  ["2026-11-04", "13:20", "Food", 260, "Lunch"],
  ["2026-11-06", "09:10", "Transport", 500, "Metro card recharge"],
  ["2026-11-08", "11:00", "Bills", 1199, "Internet"],
  ["2026-11-10", "20:15", "Food", 640, "Dinner with friends"],
  ["2026-11-13", "17:30", "Groceries", 890, "Vegetables and fruits"],
  ["2026-11-15", "16:05", "Shopping", 1499, "Jacket"],
  ["2026-11-18", "12:00", "Health", 380, "Pharmacy"],
  ["2026-11-21", "19:45", "Transport", 260, "Cab"],
  ["2026-11-25", "21:10", "Food", 450, "Pizza"],
  ["2026-11-28", "10:30", "Bills", 349, "Mobile recharge"],

  // ---- December 2026, 1 to 21 (38 payments) ----
  // Rent: 1 payment, ₹18,000
  ["2026-12-01", "10:00", "Rent", 18000, "December rent"],
  // Groceries: 8 payments, ₹5,990
  ["2026-12-02", "18:20", "Groceries", 320, "Milk and bread"],
  ["2026-12-04", "11:05", "Groceries", 1480, "Weekly groceries"],
  ["2026-12-07", "19:10", "Groceries", 410, "Fruits"],
  ["2026-12-09", "10:30", "Groceries", 960, "Rice and dal"],
  ["2026-12-12", "17:45", "Groceries", 540, "Vegetables"],
  ["2026-12-15", "12:15", "Groceries", 1230, "Supermarket"],
  ["2026-12-18", "18:50", "Groceries", 280, "Eggs and milk"],
  ["2026-12-21", "11:40", "Groceries", 770, "Cooking oil"],
  // Food: 11 payments, ₹4,520
  ["2026-12-01", "20:30", "Food", 560, "Dinner"],
  ["2026-12-03", "13:20", "Food", 320, "Lunch"],
  ["2026-12-05", "16:40", "Food", 180, "Coffee"],
  ["2026-12-06", "21:00", "Food", 740, "Pizza night"],
  ["2026-12-08", "13:05", "Food", 290, "Lunch"],
  ["2026-12-10", "09:15", "Food", 150, "Breakfast"],
  ["2026-12-11", "20:10", "Food", 420, "Biryani"],
  ["2026-12-13", "19:45", "Food", 860, "Dinner with friends"],
  ["2026-12-16", "13:30", "Food", 310, "Lunch"],
  ["2026-12-17", "17:00", "Food", 120, "Tea and snacks"],
  ["2026-12-20", "20:25", "Food", 570, "Dinner"],
  // Bills: 3 payments, ₹2,660
  ["2026-12-03", "10:00", "Bills", 349, "Mobile recharge"],
  ["2026-12-10", "11:30", "Bills", 1199, "Internet"],
  ["2026-12-14", "09:40", "Bills", 1112, "Gas cylinder"],
  // Shopping: 4 payments, ₹2,751
  ["2026-12-06", "15:30", "Shopping", 799, "T-shirt"],
  ["2026-12-13", "12:40", "Shopping", 650, "Books"],
  ["2026-12-17", "18:15", "Shopping", 453, "Kitchen supplies"],
  ["2026-12-19", "16:20", "Shopping", 849, "Earphones"],
  // Transport: 9 payments, ₹2,110
  ["2026-12-02", "09:10", "Transport", 60, "Metro"],
  ["2026-12-04", "08:55", "Transport", 120, "Auto"],
  ["2026-12-05", "22:15", "Transport", 340, "Cab home"],
  ["2026-12-09", "09:00", "Transport", 500, "Metro card recharge"],
  ["2026-12-11", "08:45", "Transport", 110, "Auto"],
  ["2026-12-14", "19:30", "Transport", 280, "Cab"],
  ["2026-12-16", "09:05", "Transport", 60, "Metro"],
  ["2026-12-19", "10:20", "Transport", 500, "Petrol"],
  ["2026-12-21", "20:50", "Transport", 140, "Auto"],
  // Health: 2 payments, ₹1,200
  ["2026-12-08", "18:00", "Health", 450, "Pharmacy"],
  ["2026-12-18", "11:00", "Health", 750, "Doctor visit"],

  // ---- December 2026, 22 to 24 (the only payments on these days) ----
  ["2026-12-22", "20:40", "Food", 640, "Dinner"],
  ["2026-12-22", "18:05", "Bills", 1460, "Electricity"],
  ["2026-12-23", "19:30", "Shopping", 899, "Phone case"],
  ["2026-12-23", "16:15", "Food", 220, "Tea and snacks"],
  ["2026-12-23", "09:20", "Transport", 140, "Auto"],
  ["2026-12-24", "13:10", "Food", 480, "Lunch"],
  ["2026-12-24", "10:42", "Groceries", 1250, "Vegetables"],
  ["2026-12-24", "09:05", "Transport", 60, "Metro"],
];
