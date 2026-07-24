/* =========================================================
   CALC — Premium Calculator
   Vanilla JS state machine + UI wiring
   ========================================================= */

(() => {
  "use strict";

  /* ---------- DOM references ---------- */
  const appEl = document.getElementById("app");
  const expressionEl = document.getElementById("expression");
  const resultEl = document.getElementById("result");
  const keypadEl = document.getElementById("keypad");

  const historyToggle = document.getElementById("historyToggle");
  const historyCount = document.getElementById("historyCount");
  const ledgerList = document.getElementById("ledgerList");
  const clearHistoryBtn = document.getElementById("clearHistory");
  const ledgerBackdrop = document.getElementById("ledgerBackdrop");

  /* ---------- Calculator state ----------
     current      : string being typed / displayed as the live operand
     previous     : stored left-hand operand (number as string)
     operator     : "add" | "subtract" | "multiply" | "divide" | null
     justEvaluated: true right after "=" so the next digit starts fresh
     hasError     : true when display is showing an error state
     history      : { expression, value, time }[] — computed calculations,
                    newest first, rendered as a git-log style ledger
  ------------------------------------------- */
  const state = {
    current: "0",
    previous: null,
    operator: null,
    justEvaluated: false,
    hasError: false,
    history: [],
  };

  const OPERATOR_SYMBOL = {
    add: "+",
    subtract: "\u2212",
    multiply: "\u00d7",
    divide: "\u00f7",
  };

  const MAX_DIGITS = 15;
  const MAX_HISTORY = 40;

  /* =========================================================
     Formatting
     ========================================================= */

  // Formats a numeric string for display: thousands separators,
  // trims float noise, keeps a trailing decimal point while typing.
  function formatForDisplay(value) {
    if (value === "" || value === "-") return value;

    const trailingDot = value.endsWith(".");
    const num = Number(value);

    if (!Number.isFinite(num)) return value;

    // Preserve user-entered decimal digits instead of re-rounding them.
    const [intPart, decPart] = value.replace("-", "").split(".");
    const sign = num < 0 ? "-" : "";
    const groupedInt = Number(intPart).toLocaleString("en-US");

    let out = sign + groupedInt;
    if (decPart !== undefined) out += "." + decPart;
    else if (trailingDot) out += ".";

    return out;
  }

  function buildExpressionText() {
    if (state.previous === null) return "\u00a0";
    const opSymbol = state.operator ? ` ${OPERATOR_SYMBOL[state.operator]} ` : " ";
    return `${formatForDisplay(state.previous)}${opSymbol}`.trimEnd();
  }

  /* =========================================================
     Render — display
     ========================================================= */
  function render() {
    resultEl.classList.remove("pulse");
    // force reflow so the pulse animation can retrigger
    void resultEl.offsetWidth;

    if (state.hasError) {
      resultEl.textContent = "Can't divide by zero";
      resultEl.dataset.state = "error";
      expressionEl.textContent = "\u00a0";
      return;
    }

    resultEl.dataset.state = "";
    resultEl.textContent = formatForDisplay(state.current);
    expressionEl.textContent = buildExpressionText();
    resultEl.classList.add("pulse");
  }

  /* =========================================================
     Render — history ledger
     ========================================================= */
  function renderHistory() {
    ledgerList.innerHTML = "";

    state.history.forEach((entry) => {
      const li = document.createElement("li");
      li.className = "ledger__entry";
      li.dataset.value = entry.value;
      li.tabIndex = 0;
      li.setAttribute("role", "button");
      li.setAttribute("aria-label", `Recall ${entry.value}`);

      const expr = document.createElement("span");
      expr.className = "ledger__expr";
      expr.textContent = entry.expression;

      const value = document.createElement("span");
      value.className = "ledger__value";
      value.textContent = formatForDisplay(entry.value);

      const time = document.createElement("span");
      time.className = "ledger__time";
      time.textContent = entry.time;

      li.append(expr, value, time);
      ledgerList.appendChild(li);
    });

    const count = state.history.length;
    historyCount.textContent = String(count);
    historyCount.hidden = count === 0;
  }

  function pushHistory(expression, value) {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    state.history.unshift({ expression, value, time });
    if (state.history.length > MAX_HISTORY) state.history.pop();
    renderHistory();
  }

  /* =========================================================
     State transitions
     ========================================================= */

  function reset() {
    state.current = "0";
    state.previous = null;
    state.operator = null;
    state.justEvaluated = false;
    state.hasError = false;
    setActiveOperatorKey(null);
    render();
  }

  function inputDigit(digit) {
    if (state.hasError) reset();

    if (state.justEvaluated) {
      state.current = digit;
      state.previous = null;
      state.operator = null;
      state.justEvaluated = false;
      setActiveOperatorKey(null);
      render();
      return;
    }

    const digitsOnly = state.current.replace(/[-.]/g, "");
    if (digitsOnly.length >= MAX_DIGITS) return;

    state.current = state.current === "0" ? digit : state.current + digit;
    render();
  }

  function inputDecimal() {
    if (state.hasError) reset();

    if (state.justEvaluated) {
      state.current = "0.";
      state.previous = null;
      state.operator = null;
      state.justEvaluated = false;
      setActiveOperatorKey(null);
      render();
      return;
    }

    if (!state.current.includes(".")) {
      state.current += ".";
      render();
    }
  }

  function chooseOperator(op) {
    if (state.hasError) reset();

    // Allow chaining: 5 + 3 + -> evaluates the pending op first.
    if (state.previous !== null && state.operator && !state.justEvaluated) {
      evaluate({ silent: true });
    }

    state.previous = state.current;
    state.operator = op;
    state.current = "0";
    state.justEvaluated = false;
    setActiveOperatorKey(op);
    render();
  }

  function toggleSign() {
    if (state.hasError) reset();
    if (state.current === "0") return;

    state.current = state.current.startsWith("-")
      ? state.current.slice(1)
      : "-" + state.current;
    render();
  }

  function applyPercent() {
    if (state.hasError) reset();

    const num = Number(state.current);
    if (!Number.isFinite(num)) return;

    // If there's a pending operator, treat percent as relative to the
    // stored operand (e.g. 200 + 10% => 10% of 200), otherwise simple /100.
    if (state.previous !== null && state.operator) {
      const base = Number(state.previous);
      state.current = trimFloat((base * num) / 100);
    } else {
      state.current = trimFloat(num / 100);
    }
    render();
  }

  function deleteLast() {
    if (state.hasError) {
      reset();
      return;
    }
    if (state.justEvaluated) return;

    state.current =
      state.current.length > 1 ? state.current.slice(0, -1) : "0";
    render();
  }

  function evaluate({ silent = false } = {}) {
    if (state.hasError) {
      reset();
      return;
    }
    if (state.operator === null || state.previous === null) return;

    const a = Number(state.previous);
    const b = Number(state.current);
    const opSymbol = OPERATOR_SYMBOL[state.operator];
    let outcome;

    switch (state.operator) {
      case "add":
        outcome = a + b;
        break;
      case "subtract":
        outcome = a - b;
        break;
      case "multiply":
        outcome = a * b;
        break;
      case "divide":
        if (b === 0) {
          state.hasError = true;
          render();
          setActiveOperatorKey(null);
          return;
        }
        outcome = a / b;
        break;
      default:
        return;
    }

    state.current = trimFloat(outcome);

    if (silent) {
      // Mid-chain evaluation: keep going with the new operator.
      state.previous = state.current;
    } else {
      const expressionText = `${formatForDisplay(String(a))} ${opSymbol} ${formatForDisplay(String(b))}`;
      pushHistory(expressionText, state.current);

      state.previous = null;
      state.operator = null;
      state.justEvaluated = true;
      setActiveOperatorKey(null);
      render();
    }
  }

  // Rounds away floating point noise (e.g. 0.1 + 0.2) and returns a string.
  function trimFloat(num) {
    if (!Number.isFinite(num)) return "0";
    const rounded = Math.round((num + Number.EPSILON) * 1e10) / 1e10;
    return String(rounded);
  }

  /* =========================================================
     Operator key highlight
     ========================================================= */
  function setActiveOperatorKey(op) {
    keypadEl.querySelectorAll(".key--op").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.action === op);
    });
  }

  /* =========================================================
     Ripple + press feedback
     ========================================================= */
  function spawnRipple(button, clientX, clientY) {
    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const x = (clientX ?? rect.left + rect.width / 2) - rect.left - size / 2;
    const y = (clientY ?? rect.top + rect.height / 2) - rect.top - size / 2;

    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;

    button.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  }

  function flashPressed(button) {
    button.classList.add("is-pressed");
    setTimeout(() => button.classList.remove("is-pressed"), 130);
  }

  /* =========================================================
     Action dispatch
     ========================================================= */
  function runAction(action) {
    switch (action) {
      case "clear":
        reset();
        break;
      case "negate":
        toggleSign();
        break;
      case "percent":
        applyPercent();
        break;
      case "decimal":
        inputDecimal();
        break;
      case "delete":
        deleteLast();
        break;
      case "equals":
        evaluate();
        break;
      case "add":
      case "subtract":
      case "multiply":
      case "divide":
        chooseOperator(action);
        break;
      default:
        break;
    }
  }

  /* =========================================================
     Pointer events (click / tap) — keypad
     ========================================================= */
  keypadEl.addEventListener("click", (event) => {
    const button = event.target.closest(".key");
    if (!button) return;

    spawnRipple(button, event.clientX, event.clientY);

    if (button.dataset.digit !== undefined) {
      inputDigit(button.dataset.digit);
    } else if (button.dataset.action) {
      runAction(button.dataset.action);
    }
  });

  /* =========================================================
     History ledger interactions
     ========================================================= */
  function setHistoryOpen(open) {
    appEl.classList.toggle("app--history-open", open);
    historyToggle.setAttribute("aria-pressed", String(open));
  }

  historyToggle.addEventListener("click", () => {
    const isOpen = appEl.classList.contains("app--history-open");
    setHistoryOpen(!isOpen);
  });

  ledgerBackdrop.addEventListener("click", () => setHistoryOpen(false));

  clearHistoryBtn.addEventListener("click", () => {
    state.history = [];
    renderHistory();
  });

  // Recall a past result into the current display when an entry is chosen.
  ledgerList.addEventListener("click", (event) => {
    const entry = event.target.closest(".ledger__entry");
    if (!entry) return;

    state.current = entry.dataset.value;
    state.previous = null;
    state.operator = null;
    state.justEvaluated = true;
    state.hasError = false;
    setActiveOperatorKey(null);
    render();
  });

  ledgerList.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const entry = event.target.closest(".ledger__entry");
    if (!entry) return;
    event.preventDefault();
    entry.click();
  });

  /* =========================================================
     Keyboard support
     ========================================================= */
  const KEY_TO_ACTION = {
    "+": "add",
    "-": "subtract",
    "*": "multiply",
    "/": "divide",
    "%": "percent",
    Enter: "equals",
    "=": "equals",
    Backspace: "delete",
    Escape: "clear",
  };

  // Maps a keyboard key to the on-screen button so we can mirror
  // the same visual feedback (ripple + press) as a real click.
  function findButtonForKey(key) {
    if (/^[0-9]$/.test(key)) {
      return keypadEl.querySelector(`[data-digit="${key}"]`);
    }
    if (key === ".") {
      return keypadEl.querySelector('[data-action="decimal"]');
    }
    const action = KEY_TO_ACTION[key];
    if (!action) return null;
    return keypadEl.querySelector(`[data-action="${action}"]`);
  }

  window.addEventListener("keydown", (event) => {
    const { key } = event;
    const isDigit = /^[0-9]$/.test(key);
    const isKnown = isDigit || key === "." || key in KEY_TO_ACTION;
    if (!isKnown) return;

    event.preventDefault();

    const button = findButtonForKey(key);
    if (button) {
      flashPressed(button);
      spawnRipple(button);
    }

    if (isDigit) {
      inputDigit(key);
    } else if (key === ".") {
      inputDecimal();
    } else {
      runAction(KEY_TO_ACTION[key]);
    }
  });

  /* ===========
     Init
     ============= */
  render();
  renderHistory();
})();
 
(() => {
  "use strict";
 
  /* ---------- DOM references ---------- */
  const expressionEl = document.getElementById("expression");
  const resultEl = document.getElementById("result");
  const keypadEl = document.getElementById("keypad");
 
  /* ---------- Calculator state ----------
     current      : string being typed / displayed as the live operand
     previous     : stored left-hand operand (number as string)
     operator     : "add" | "subtract" | "multiply" | "divide" | null
     justEvaluated: true right after "=" so the next digit starts fresh
     hasError     : true when display is showing an error state
  ------------------------------------------- */
  const state = {
    current: "0",
    previous: null,
    operator: null,
    justEvaluated: false,
    hasError: false,
  };
 
  const OPERATOR_SYMBOL = {
    add: "+",
    subtract: "\u2212",
    multiply: "\u00d7",
    divide: "\u00f7",
  };
 
  const MAX_DIGITS = 15;
 
  /* =========================================================
     Formatting
     ========================================================= */
 
  // Formats a numeric string for display: thousands separators,
  // trims float noise, keeps a trailing decimal point while typing.
  function formatForDisplay(value) {
    if (value === "" || value === "-") return value;
 
    const trailingDot = value.endsWith(".");
    const num = Number(value);
 
    if (!Number.isFinite(num)) return value;
 
    // Preserve user-entered decimal digits instead of re-rounding them.
    const [intPart, decPart] = value.replace("-", "").split(".");
    const sign = num < 0 ? "-" : "";
    const groupedInt = Number(intPart).toLocaleString("en-US");
 
    let out = sign + groupedInt;
    if (decPart !== undefined) out += "." + decPart;
    else if (trailingDot) out += ".";
 
    return out;
  }
 
  function buildExpressionText() {
    if (state.previous === null) return "\u00a0";
    const opSymbol = state.operator ? ` ${OPERATOR_SYMBOL[state.operator]} ` : " ";
    return `${formatForDisplay(state.previous)}${opSymbol}`.trimEnd();
  }
 
  /* =========================================================
     Render
     ========================================================= */
  function render() {
    resultEl.classList.remove("pulse");
    // force reflow so the pulse animation can retrigger
    void resultEl.offsetWidth;
 
    if (state.hasError) {
      resultEl.textContent = "Can't divide by zero";
      resultEl.dataset.state = "error";
      expressionEl.textContent = "\u00a0";
      return;
    }
 
    resultEl.dataset.state = "";
    resultEl.textContent = formatForDisplay(state.current);
    expressionEl.textContent = buildExpressionText();
    resultEl.classList.add("pulse");
  }
 
  /* =========================================================
     State transitions
     ========================================================= */
 
  function reset() {
    state.current = "0";
    state.previous = null;
    state.operator = null;
    state.justEvaluated = false;
    state.hasError = false;
    setActiveOperatorKey(null);
    render();
  }
 
  function inputDigit(digit) {
    if (state.hasError) reset();
 
    if (state.justEvaluated) {
      state.current = digit;
      state.previous = null;
      state.operator = null;
      state.justEvaluated = false;
      setActiveOperatorKey(null);
      render();
      return;
    }
 
    const digitsOnly = state.current.replace(/[-.]/g, "");
    if (digitsOnly.length >= MAX_DIGITS) return;
 
    state.current = state.current === "0" ? digit : state.current + digit;
    render();
  }
 
  function inputDecimal() {
    if (state.hasError) reset();
 
    if (state.justEvaluated) {
      state.current = "0.";
      state.previous = null;
      state.operator = null;
      state.justEvaluated = false;
      setActiveOperatorKey(null);
      render();
      return;
    }
 
    if (!state.current.includes(".")) {
      state.current += ".";
      render();
    }
  }
 
  function chooseOperator(op) {
    if (state.hasError) reset();
 
    // Allow chaining: 5 + 3 + -> evaluates the pending op first.
    if (state.previous !== null && state.operator && !state.justEvaluated) {
      evaluate({ silent: true });
    }
 
    state.previous = state.current;
    state.operator = op;
    state.current = "0";
    state.justEvaluated = false;
    setActiveOperatorKey(op);
    render();
  }
 
  function toggleSign() {
    if (state.hasError) reset();
    if (state.current === "0") return;
 
    state.current = state.current.startsWith("-")
      ? state.current.slice(1)
      : "-" + state.current;
    render();
  }
 
  function applyPercent() {
    if (state.hasError) reset();
 
    const num = Number(state.current);
    if (!Number.isFinite(num)) return;
 
    // If there's a pending operator, treat percent as relative to the
    // stored operand (e.g. 200 + 10% => 10% of 200), otherwise simple /100.
    if (state.previous !== null && state.operator) {
      const base = Number(state.previous);
      state.current = trimFloat((base * num) / 100);
    } else {
      state.current = trimFloat(num / 100);
    }
    render();
  }
 
  function deleteLast() {
    if (state.hasError) {
      reset();
      return;
    }
    if (state.justEvaluated) return;
 
    state.current =
      state.current.length > 1 ? state.current.slice(0, -1) : "0";
    render();
  }
 
  function evaluate({ silent = false } = {}) {
    if (state.hasError) {
      reset();
      return;
    }
    if (state.operator === null || state.previous === null) return;
 
    const a = Number(state.previous);
    const b = Number(state.current);
    let outcome;
 
    switch (state.operator) {
      case "add":
        outcome = a + b;
        break;
      case "subtract":
        outcome = a - b;
        break;
      case "multiply":
        outcome = a * b;
        break;
      case "divide":
        if (b === 0) {
          state.hasError = true;
          render();
          setActiveOperatorKey(null);
          return;
        }
        outcome = a / b;
        break;
      default:
        return;
    }
 
    state.current = trimFloat(outcome);
 
    if (silent) {
      // Mid-chain evaluation: keep going with the new operator.
      state.previous = state.current;
    } else {
      state.previous = null;
      state.operator = null;
      state.justEvaluated = true;
      setActiveOperatorKey(null);
      render();
    }
  }
 
  // Rounds away floating point noise (e.g. 0.1 + 0.2) and returns a string.
  function trimFloat(num) {
    if (!Number.isFinite(num)) return "0";
    const rounded = Math.round((num + Number.EPSILON) * 1e10) / 1e10;
    return String(rounded);
  }
 
  /* =========================================================
     Operator key highlight
     ========================================================= */
  function setActiveOperatorKey(op) {
    keypadEl.querySelectorAll(".key--op").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.action === op);
    });
  }
 
  /* =========================================================
     Ripple + press feedback
     ========================================================= */
  function spawnRipple(button, clientX, clientY) {
    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const x = (clientX ?? rect.left + rect.width / 2) - rect.left - size / 2;
    const y = (clientY ?? rect.top + rect.height / 2) - rect.top - size / 2;
 
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
 
    button.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  }
 
  function flashPressed(button) {
    button.classList.add("is-pressed");
    setTimeout(() => button.classList.remove("is-pressed"), 130);
  }
 
  /* =========================================================
     Action dispatch
     ========================================================= */
  function runAction(action) {
    switch (action) {
      case "clear":
        reset();
        break;
      case "negate":
        toggleSign();
        break;
      case "percent":
        applyPercent();
        break;
      case "decimal":
        inputDecimal();
        break;
      case "delete":
        deleteLast();
        break;
      case "equals":
        evaluate();
        break;
      case "add":
      case "subtract":
      case "multiply":
      case "divide":
        chooseOperator(action);
        break;
      default:
        break;
    }
  }
 
  /* =========================================================
     Pointer events (click / tap)
     ========================================================= */
  keypadEl.addEventListener("click", (event) => {
    const button = event.target.closest(".key");
    if (!button) return;
 
    spawnRipple(button, event.clientX, event.clientY);
 
    if (button.dataset.digit !== undefined) {
      inputDigit(button.dataset.digit);
    } else if (button.dataset.action) {
      runAction(button.dataset.action);
    }
  });
 
  /* =========================================================
     Keyboard support
     ========================================================= */
  const KEY_TO_ACTION = {
    "+": "add",
    "-": "subtract",
    "*": "multiply",
    "/": "divide",
    "%": "percent",
    Enter: "equals",
    "=": "equals",
    Backspace: "delete",
    Escape: "clear",
  };
 
  // Maps a keyboard key to the on-screen button so we can mirror
  // the same visual feedback (ripple + press) as a real click.
  function findButtonForKey(key) {
    if (/^[0-9]$/.test(key)) {
      return keypadEl.querySelector(`[data-digit="${key}"]`);
    }
    if (key === ".") {
      return keypadEl.querySelector('[data-action="decimal"]');
    }
    const action = KEY_TO_ACTION[key];
    if (!action) return null;
    return keypadEl.querySelector(`[data-action="${action}"]`);
  }
 
  window.addEventListener("keydown", (event) => {
    const { key } = event;
    const isDigit = /^[0-9]$/.test(key);
    const isKnown = isDigit || key === "." || key in KEY_TO_ACTION;
    if (!isKnown) return;
 
    event.preventDefault();
 
    const button = findButtonForKey(key);
    if (button) {
      flashPressed(button);
      spawnRipple(button);
    }
 
    if (isDigit) {
      inputDigit(key);
    } else if (key === ".") {
      inputDecimal();
    } else {
      runAction(KEY_TO_ACTION[key]);
    }
  });
 
  /* =========================================================
     Init
     ========================================================= */
  render();
})();
 
