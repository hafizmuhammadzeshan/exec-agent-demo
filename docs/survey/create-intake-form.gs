/**
 * Personal OS Agent: pre-work questionnaire, as a Google Form.
 *
 * HOW TO USE
 *  1. Go to https://script.google.com and create a new project.
 *  2. Paste this whole file over the default code and save.
 *  3. Choose the function createIntakeForm and click Run. Approve the permissions when asked
 *     (it needs to create a Form and a Sheet in your Google Drive).
 *  4. Open View > Logs (or Execution log). It prints the link to SEND to the client, the link to
 *     EDIT the form, and the response Sheet where answers will arrive.
 *
 * The question titles start with the ids the dashboard's importer reads (T1, P3, D2 ...), so the
 * CSV exported from the response sheet imports as it is: `pnpm survey:import responses.csv`.
 * Do not rename the ids or the [bracketed parts] of a title. You can change the wording after them.
 *
 * NOT IN THIS FORM: passwords, API keys or logins. Those go through the secure password link.
 */

var FORM_TITLE = "Personal OS Agent: pre-work questionnaire";

var DEPARTMENTS = ["Sales", "Accounts", "HR", "Operations", "Suppliers", "Admin"];

var TAGS = [
  "Client relationships",
  "Money and revenue",
  "Strategic goals",
  "People and HR",
  "Sales pipeline",
  "Legal and compliance",
  "Internal operations",
  "Suppliers and partners",
  "Reputation and brand",
  "Admin",
];

var TIME_ZONES = [
  "Europe/London",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Zurich",
  "Europe/Stockholm",
  "Europe/Athens",
  "Europe/Istanbul",
  "Europe/Moscow",
  "Africa/Cairo",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Manila",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Perth",
  "Australia/Brisbane",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Pacific/Auckland",
  "America/Halifax",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "America/Vancouver",
  "America/Mexico_City",
  "America/Bogota",
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "UTC",
];

var CURRENCIES = [
  "GBP (£)",
  "USD ($)",
  "EUR (€)",
  "AUD (A$)",
  "CAD (C$)",
  "NZD (NZ$)",
  "AED",
  "PKR",
  "INR",
  "ZAR",
  "SGD",
  "HKD",
  "JPY",
  "CHF",
  "SEK",
  "NOK",
  "DKK",
  "NGN",
  "KES",
  "EGP",
  "BRL",
  "MXN",
];

var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

var SUMMARY_TIMES = [
  "07:00",
  "08:00",
  "09:00",
  "10:00",
  "11:00",
  "12:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
  "18:00",
  "19:00",
];

var INTERRUPTS = [
  "An urgent Tier A client issue",
  "A VIP",
  "A family or school emergency",
  "A payment or legal deadline today",
  "Never",
];

/**
 * The ten stress-check (Perceived Stress Scale) statements. Paste the wording from your own copy of
 * the scale here, one string per statement. Left empty, the optional A5 section is skipped.
 */
var PSS_ITEMS = [];

// The ten "which would you do first" situations, from the pack. [id, option A, option B].
var DIALS = [
  [
    "Q1",
    "A Tier A client needs a revised quote by 5 pm today",
    "Work on the board pack due in three weeks, which delivers a quarterly goal",
  ],
  ["Q2", "Clear five small urgent admin requests", "Spend an hour on your top quarterly goal"],
  ["Q3", "A staff member's pay has not arrived today", "A key client wants a call tomorrow"],
  ["Q4", "Chase an overdue payment of $20,000 today", "Fix a Tier A client's complaint today"],
  [
    "Q5",
    "Your sales team handles a new lead and you hear about it in the summary",
    "You are told about every new lead as it arrives",
  ],
  ["Q6", "HR questions go straight to your HR lead", "HR questions come to you first"],
  [
    "Q7",
    "A supplier chasing an invoice goes straight to your finance person",
    "You see every supplier payment chase",
  ],
  [
    "Q8",
    "During focus time, interrupt me for an urgent Tier A client issue",
    "Protect focus time; tell me at the next summary unless I would miss the deadline",
  ],
  [
    "Q9",
    "An investor emails at 10 pm about a 9 am call: notify me tonight",
    "Put it at the top of my morning plan",
  ],
  [
    "Q10",
    'A 48-hour "exclusive" offer from someone you don\'t know',
    "Nothing; ignore unknown senders' deadlines",
  ],
];

// ── Builders ──────────────────────────────────────────────────────────────

function section_(form, title, description) {
  form
    .addPageBreakItem()
    .setTitle(title)
    .setHelpText(description || "");
}

function shortText_(form, title, opts) {
  opts = opts || {};
  var item = form.addTextItem().setTitle(title).setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  if (opts.number) {
    item.setValidation(
      FormApp.createTextValidation()
        .setHelpText("Enter a number, for example 40")
        .requireNumberGreaterThanOrEqualTo(0)
        .build(),
    );
  }
  return item;
}

function paragraph_(form, title, opts) {
  opts = opts || {};
  var item = form.addParagraphTextItem().setTitle(title).setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  return item;
}

function choice_(form, title, values, opts) {
  opts = opts || {};
  var item = form.addMultipleChoiceItem().setTitle(title).setChoiceValues(values);
  item.setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  if (opts.other) item.showOtherOption(true);
  return item;
}

function dropdown_(form, title, values, opts) {
  opts = opts || {};
  var item = form.addListItem().setTitle(title).setChoiceValues(values);
  item.setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  return item;
}

function checkboxes_(form, title, values, opts) {
  opts = opts || {};
  var item = form.addCheckboxItem().setTitle(title).setChoiceValues(values);
  item.setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  if (opts.max) {
    item.setValidation(
      FormApp.createCheckboxValidation()
        .setHelpText("Pick at most " + opts.max)
        .requireSelectAtMost(opts.max)
        .build(),
    );
  }
  return item;
}

function grid_(form, title, rows, columns, opts) {
  opts = opts || {};
  var item = form.addGridItem().setTitle(title).setRows(rows).setColumns(columns);
  item.setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  if (opts.onePerColumn) {
    item.setValidation(
      FormApp.createGridValidation()
        .setHelpText("Use each rank once")
        .requireLimitOneResponsePerColumn()
        .build(),
    );
  }
  return item;
}

function scale_(form, title, low, high, lowLabel, highLabel, opts) {
  opts = opts || {};
  var item = form.addScaleItem().setTitle(title).setBounds(low, high);
  item.setLabels(lowLabel, highLabel).setRequired(!!opts.required);
  if (opts.help) item.setHelpText(opts.help);
  return item;
}

// ── The form ──────────────────────────────────────────────────────────────

function createIntakeForm() {
  var form = FormApp.create(FORM_TITLE);
  form.setDescription(
    "This sets up your personal agent before the workshop, so the session is spent on decisions, " +
      "not setup. It takes about 30 minutes and the owner of the agent should answer it personally. " +
      "There are no wrong answers: the agent keeps learning from your approvals and rejections. " +
      "Questions marked Optional can be skipped. " +
      "Please do not type passwords or keys here. Use the secure password link for those.",
  );
  form.setCollectEmail(true);
  form.setAllowResponseEdits(true);
  form.setProgressBar(true);
  form.setShowLinkToRespondAgain(false);
  form.setConfirmationMessage(
    "Thank you. Your answers are saved. If anything changes before the workshop, open the link " +
      "again and edit your response.",
  );

  // Part 1: your tech stack ---------------------------------------------------------------
  section_(form, "Part 1: you and your tools", "These tell us which connectors to set up.");

  var t1 = "T1. Business name, owner's name and role";
  shortText_(form, t1 + " [Business name]", { required: true });
  shortText_(form, t1 + " [Owner's name]", { required: true });
  shortText_(form, t1 + " [Role]", {
    required: true,
    help: "For example: Founder, Managing director",
  });

  var t2 = "T2. Time zone and currency";
  dropdown_(form, t2 + " [Time zone]", TIME_ZONES, { required: true });
  dropdown_(form, t2 + " [Currency]", CURRENCIES, { required: true });

  choice_(form, "T3. Which email system do you use?", ["Google Workspace", "Microsoft 365"], {
    required: true,
    other: true,
  });
  choice_(form, "T4. Which calendar?", ["Google", "Microsoft"], { required: true, other: true });
  choice_(form, "T5. Which team chat?", ["Slack", "Microsoft Teams", "Google Chat", "None"], {
    required: true,
  });
  choice_(form, "T6. Do you use WhatsApp for work on this phone number?", ["Yes", "No"], {
    required: true,
    help: "The agent can only read WhatsApp. It never sends.",
  });
  choice_(
    form,
    "T7. Which task or project tool do you use today?",
    ["Notion", "Asana", "ClickUp", "Trello", "Monday", "None"],
    { other: true, help: "Optional. Only matters if you want tasks mirrored there." },
  );
  shortText_(form, "T8. Which CRM?", {
    help: "For example HubSpot, Salesforce, Pipedrive. Leave blank if none.",
  });
  shortText_(form, "T9. Which accounting software?", {
    help: "For example Xero, QuickBooks. Leave blank if none.",
  });
  choice_(
    form,
    "T10. Where are your files kept?",
    ["Google Drive", "OneDrive or SharePoint", "Dropbox"],
    { other: true, help: "Optional." },
  );
  shortText_(form, "T11. Roughly how many emails needing a reply do you get a day?", {
    required: true,
    number: true,
  });

  var t12 = "T12. How many people are on your team, and how many will receive delegated tasks?";
  shortText_(form, t12 + " [Team size]", { required: true, number: true });
  shortText_(form, t12 + " [Receiving delegated tasks]", { required: true, number: true });

  var t13 = "T13. Do you have a workspace admin, and who?";
  shortText_(form, t13 + " [Name]");
  shortText_(form, t13 + " [Email]");

  choice_(
    form,
    "T14. Can you create a separate mailbox for the agent?",
    ["Yes", "No", "Not sure"],
    {
      required: true,
    },
  );
  paragraph_(form, "T15. Any tools you want the agent to read from that are not listed?");
  paragraph_(form, "T16. People the agent may delegate to", {
    required: true,
    help:
      "One person per line: Name, email, role, department, chat handle. For example:\n" +
      "Jo Smith, jo@yourbusiness.com, Sales lead, sales, @jo\n" +
      "Use the same names you give as delegates and backups in Part 3. Nothing is delegated to " +
      "anyone who is not on this list.",
  });

  // Part 2: how you prioritise --------------------------------------------------------------
  section_(form, "Part 2: how you prioritise", "These become your agent's starting rules.");

  var ranks = [];
  for (var r = 1; r <= TAGS.length; r++) ranks.push(String(r));
  grid_(form, "P1. Rank these from most to least important to your business", TAGS, ranks, {
    required: true,
    onePerColumn: true,
    help: "1 is the most important, 10 the least. Use each number once.",
  });
  shortText_(
    form,
    "P2. Is anything missing from that list, or named differently in your business?",
  );

  var p3 = "P3. Your 3 to 5 goals for this quarter. Revenue targets are welcome.";
  for (var g = 1; g <= 5; g++) {
    shortText_(form, p3 + " [Goal " + g + "]", { required: g <= 3 });
  }

  var oneLine = "One per line. A name, or an email domain such as @northwind.com.";
  paragraph_(form, "P4. Your most important clients (Tier A), by name or email domain", {
    required: true,
    help: oneLine,
  });
  paragraph_(form, "P5. Other key clients (Tier B)", { help: oneLine });
  paragraph_(
    form,
    "P6. Other people whose messages always matter: board, investors, key partners",
    {
      help: oneLine,
    },
  );
  paragraph_(form, "P7. Family and school contacts whose urgent messages should always reach you", {
    help: oneLine,
  });
  shortText_(
    form,
    "P8. Above what amount should the agent always ask you before anything is delegated?",
    {
      required: true,
      number: true,
      help: "A number in your currency, for example 1000.",
    },
  );
  grid_(
    form,
    "P9. How quickly do you expect to reply to Tier A clients, other clients, your team and everyone else?",
    ["Tier A clients", "Other clients", "Your team", "Everyone else"],
    ["Same hour", "Same day", "Next day", "This week"],
    { help: "Optional. Skip it if you are short on time." },
  );

  // Part 3: who handles what ----------------------------------------------------------------------
  section_(form, "Part 3: who handles what", "This is how your agent decides who gets a task.");

  grid_(
    form,
    "D1. For each department: should the agent always delegate, ask you each time, or leave it with you?",
    DEPARTMENTS,
    ["Always delegate", "Prompt me", "Always mine"],
    { required: true },
  );
  paragraph_(form, "D1. Other departments you want to add, with the same choice", {
    help: "One per line, for example:\nSupport: Always delegate\nEngineering: Always mine",
  });
  var d2 = "D2. For each department, who receives delegated work, and who is the backup?";
  for (var d = 0; d < DEPARTMENTS.length; d++) {
    shortText_(form, d2 + " [" + DEPARTMENTS[d] + "]", {
      help: "Name, then the backup, for example: Jo Smith, backup Kim Wu. Leave blank if you keep it.",
    });
  }
  paragraph_(form, "D2. Delegates for the other departments you added", {
    help: "One per line, for example:\nSupport: Sam Support, backup Ray Fox",
  });
  dropdown_(
    form,
    "D3. When a delegated task has a due date, how long before it should the agent chase?",
    ["1 hour", "2 hours", "3 hours (default)", "6 hours", "12 hours", "1 day"],
    { required: true },
  );
  dropdown_(
    form,
    "D4. When a delegated task has no due date, how long after hand-off should the agent chase?",
    ["12 hours", "24 hours", "48 hours (default)", "3 days", "1 week"],
    { required: true },
  );

  // Part 4: your time ---------------------------------------------------------------------------------
  section_(form, "Part 4: your time", "How the agent plans your day.");

  var c1 = "C1. Your working days and hours";
  checkboxes_(form, c1 + " [Days]", DAYS, { required: true });
  shortText_(form, c1 + " [Start time]", {
    required: true,
    help: "24-hour time, for example 09:00",
  });
  shortText_(form, c1 + " [End time]", { required: true, help: "24-hour time, for example 17:30" });
  shortText_(form, "C2. Focus time you want protected, for example 9 am to 11 am", {
    help: "Write it as a range, for example: 9 am to 11 am. Leave blank if none.",
  });
  shortText_(
    form,
    "C3. Of your working day, how many minutes are realistically available for focused work?",
    {
      number: true,
      help: "Suggested: 300. Leave blank to use 300.",
    },
  );
  shortText_(form, "C4. The most priority tasks you want blocked into one day", {
    number: true,
    help: "Optional. Used for day planning, which comes later.",
  });
  choice_(
    form,
    "C5. Time reserved for important but not urgent work",
    ["None", "60 minutes three days a week", "60 minutes daily"],
    { help: "Optional. Used for day planning, which comes later." },
  );
  paragraph_(form, "C6. Rules for your time, in your own words", {
    help: 'For example: "no sales meetings before 10 am" or "I don\'t work Saturdays".',
  });

  // Part 5: interruptions and updates ---------------------------------------------------------------------
  section_(form, "Part 5: interruptions and updates", "When the agent may contact you.");

  checkboxes_(
    form,
    "N1. When should the agent send you a summary? Pick up to three times.",
    SUMMARY_TIMES,
    {
      required: true,
      max: 3,
    },
  );
  checkboxes_(form, "N2. Interrupt me straight away only for", INTERRUPTS, {
    help: "Optional. Leave blank and nothing will interrupt you.",
  });
  checkboxes_(form, "N3. Outside working hours, what may interrupt you?", INTERRUPTS, {
    help: "Optional.",
  });

  // Part 6: agent set-up -----------------------------------------------------------------------------------
  section_(form, "Part 6: agent set-up", "A few settings for how the agent works.");

  choice_(
    form,
    "A1. Should approved emails go from the agent's own mailbox or from your address?",
    ["Agent mailbox (recommended)", "My address"],
    { required: true },
  );
  var a2 = "A2. Daily AI budget, extra budget for urgent work, and monthly ceiling";
  shortText_(form, a2 + " [Daily budget]", {
    required: true,
    number: true,
    help: "In your currency, for example 5",
  });
  shortText_(form, a2 + " [Urgent-work budget]", {
    required: true,
    number: true,
    help: "For example 5",
  });
  shortText_(form, a2 + " [Monthly ceiling]", {
    required: true,
    number: true,
    help: "For example 100",
  });
  choice_(
    form,
    "A3. How far back should the agent read on its first run?",
    ["7 days", "14 days", "30 days (recommended)", "60 days"],
    { required: true },
  );
  var a4 = "A4. Today, on a scale of 1 to 7";
  scale_(form, a4 + " [Overwhelmed]", 1, 7, "Not at all overwhelmed", "Extremely overwhelmed", {
    help: "Optional. A baseline so we can show you the change after 30 days.",
  });
  scale_(form, a4 + " [In control]", 1, 7, "Not at all in control", "Completely in control");
  scale_(form, a4 + " [Effective]", 1, 7, "Not at all effective", "Extremely effective");

  if (PSS_ITEMS.length === 10) {
    for (var s = 0; s < PSS_ITEMS.length; s++) {
      scale_(
        form,
        "A5. Optional stress check [Question " + (s + 1) + "]",
        0,
        4,
        "Never",
        "Very often",
        {
          help: PSS_ITEMS[s],
        },
      );
    }
  } else {
    Logger.log(
      "A5 (optional stress check) was skipped: add the ten statements to PSS_ITEMS to include it.",
    );
  }

  // Part 7: which would you do first -----------------------------------------------------------------------
  section_(
    form,
    "Part 7: which would you do first?",
    "Each question gives two real situations. Pick the one you would deal with first. There is no " +
      "right answer; this sets your starting style.",
  );
  for (var q = 0; q < DIALS.length; q++) {
    var dial = DIALS[q];
    choice_(
      form,
      dial[0] + ". Which would you deal with first?",
      ["A: " + dial[1], "B: " + dial[2]],
      {
        required: true,
      },
    );
  }

  // Answers land in a Sheet ------------------------------------------------------------------------------------
  var sheet = SpreadsheetApp.create(FORM_TITLE + " (responses)");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log("SEND THIS LINK to the client: " + form.getPublishedUrl());
  Logger.log("Edit the form: " + form.getEditUrl());
  Logger.log("Responses sheet: " + sheet.getUrl());
  return form.getPublishedUrl();
}
