// app.js (ES module)
const container = document.getElementById('container');
const fromDatePicker = document.getElementById('fromDate');
const toDatePicker = document.getElementById('toDate');
const btnFetch = document.getElementById('btnFetch');
const btnTemp = document.getElementById('btnTemp');
const btnHum = document.getElementById('btnHum');

const btnPlay = document.getElementById('btnPlay');
const btnPause = document.getElementById('btnPause');
const btnBackward = document.getElementById('btnBackward');
const btnForward = document.getElementById('btnForward');
const progressEl = document.getElementById('progress');

const modal = document.getElementById('modal');
const modalClose = document.getElementById('modalClose');
const modalTitle = document.getElementById('modalTitle');
const modalChartCanvas = document.getElementById('modalChart');
const toggleDatasetBtn = document.getElementById('toggleDataset');

let measurements = []; // as returned from server
let measurementMap = new Map(); // nodeId -> measurement object
let globalTimes = []; // sorted unique timestamps (ISO strings)
let seqIndex = 0;
let playTimer = null;
let currentMode = 'temp'; // 'temp' or 'hum'
let playing = false;
let modalNode = null;
let modalDataset = 'temp'; // for modal chart
let modalChart = null;

// --- helper: format date for input (yyyy-mm-dd) ---
function toDateInputString(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// --- init: default dates (last 5 days) ---
(function initDates() {
  const now = new Date();
  const to = new Date(now);
  const from = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

  fromDatePicker.value = from.toISOString().slice(0, 16); //toDateInputString(from);
  toDatePicker.value = to.toISOString().slice(0, 16); //toDateInputString(to);
})();

// --- fetch function ---
async function fetchMeasurements(dateFromISO, dateToISO) {
  try {
    const resp = await fetch(`/api/measurements?dateFrom=${encodeURIComponent(dateFromISO)}&dateTo=${encodeURIComponent(dateToISO)}`);
    if (!resp.ok) throw new Error('Network error');
    const payload = await resp.json();
    return payload.measurements || [];
  } catch (e) {
    console.error('fetchMeasurements error', e);
    return [];
  }
}

// --- utility to compute last/min/max from series ---
function getLast(arr) {
  if (!arr || arr.length === 0) return null;
  return arr.reduce((acc, v) => new Date(v.dateTime) > new Date(acc.dateTime) ? v : acc, arr[0]);
}
function minValue(arr) {
  if (!arr || arr.length === 0) return null;
  return Math.min(...arr.map(x => x.value));
}
function maxValue(arr) {
  if (!arr || arr.length === 0) return null;
  return Math.max(...arr.map(x => x.value));
}

// --- Build maps & global sequence of times ---
function buildMapsAndTimes(measurementsList) {
  measurementMap.clear();
  const timesSet = new Set();
  for (const m of measurementsList) {
    measurementMap.set(m.nodeId, m);
    (m.temperatures || []).forEach(t => timesSet.add(new Date(t.dateTime).toISOString()));
    (m.humidities || []).forEach(h => timesSet.add(new Date(h.dateTime).toISOString()));
  }
  // sorted ascending
  globalTimes = Array.from(timesSet).sort((a, b) => new Date(a) - new Date(b));
}

// --- fill values into room divs for a given timestamp index ---
function applyValuesAtIndex(idx) {
  if (!globalTimes.length) return;
  const ts = globalTimes[idx];
  document.querySelector(".timestamp-display").innerText =
    new Date(ts).toLocaleString();
  updateBackground(new Date(ts));
  // for each measurement, find entry at or before ts (we choose exact match if available)
  for (const [nodeId, m] of measurementMap.entries()) {
    const boxes = document.getElementsByClassName(nodeId);
    if (boxes.length === 0) continue;

    // get temperature sample at ts (exact match) or most recent <= ts
    const tempSample = findSampleAtOrBefore(m.temperatures, ts);
    const humSample = findSampleAtOrBefore(m.humidities, ts);

    for (const box of boxes) {
      const valEl = box.querySelector('.value');
      if (!valEl) continue;
      if (currentMode === 'temp') {
        if (tempSample) {
          const last = tempSample.value;
          const minT = minValue(m.temperatures);
          const maxT = maxValue(m.temperatures);
          valEl.textContent = `${last} °C\n${minT} °C/${maxT} °C`;
          // color by temp
          box.style.background = tempToColor(last, m);
          box.style.color = lumaFromColor(box.style.background) > 160 ? '#000' : '#fff';
        } else {
          valEl.textContent = `—`;
          box.style.background = '#ddd';
          box.style.color = '#000';
        }
      } else { // humidity
        if (humSample) {
          const last = humSample.value;
          const minH = minValue(m.humidities);
          const maxH = maxValue(m.humidities);
          valEl.textContent = `${last} %\n${minH} %/${maxH} %`;
          box.style.background = humidityToColor(last);
          box.style.color = lumaFromColor(box.style.background) > 160 ? '#000' : '#fff';
        } else {
          valEl.textContent = `—`;
          box.style.background = '#eee';
          box.style.color = '#000';
        }
      }
    }
  }
  // update progress
  const progress = Math.round((idx / Math.max(1, globalTimes.length - 1)) * 100);
  progressEl.value = progress;
}

// find sample with dateTime <= ts (if exact match not found)
function findSampleAtOrBefore(arr, ts) {
  if (!arr || arr.length === 0) return null;
  // sort by date ascending once (arr might already be sorted)
  // find last where date <= ts
  let chosen = null;
  const tVal = new Date(ts);
  for (const s of arr) {
    const sd = new Date(s.dateTime);
    if (sd <= tVal) chosen = s;
    else break;
  }
  return chosen;
}

// --- color helpers (temperature gradient) ---
function tempToColor(temp, measurement) {
  // compute global min/max based on last temps if available, fallback fixed
  const allLastTemps = Array.from(measurementMap.values())
    .map(m => { const last = getLast(m.temperatures); return last ? last.value : null; })
    .filter(x => x != null);
  const min = allLastTemps.length ? Math.min(...allLastTemps) : 0;
  const max = allLastTemps.length ? Math.max(...allLastTemps) : 40;
  const norm = (temp - min) / ((max === min) ? 1 : (max - min));
  const hue = Math.round((1 - norm) * 240); // blue->red
  return `hsl(${hue} 70% 50%)`;
}
function humidityToColor(h) {
  // map 0-100 -> light/darker blue
  const v = Math.max(0, Math.min(100, h));
  const light = Math.round(90 - v * 0.5);
  return `hsl(210 60% ${light}%)`;
}

// temporary DOM trick to get luma from color string
function lumaFromColor(colorStr) {
  const tmp = document.createElement('div');
  tmp.style.color = colorStr;
  tmp.style.display = 'none';
  document.body.appendChild(tmp);
  const cs = getComputedStyle(tmp).color;
  document.body.removeChild(tmp);
  const m = cs.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return 0;
  const r = +m[1], g = +m[2], b = +m[3];
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// --- UI actions: fetch on OK click ---
btnFetch.addEventListener('click', async () => {
  await loadForDatesFromInputs();
});

// prepare ISO strings from inputs (start of from-date to end of to-date)
function isoRangeFromInputs() {
  const fromVal = fromDatePicker.value;
  const toVal = toDatePicker.value;
  if (!fromVal || !toVal) {
    const now = new Date();
    const to = new Date(now);
    const from = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    return { dateFrom: from.toISOString(), dateTo: to.toISOString() };
  }
  // from at 00:00:00
  const dateFrom = new Date(fromVal).toISOString();
  // to at 23:59:59.999
  const d = new Date(toVal);
  return { dateFrom: dateFrom, dateTo: d.toISOString() };
}

// load initial or requested data
async function loadForDatesFromInputs() {
  const { dateFrom, dateTo } = isoRangeFromInputs();
  measurements = await fetchMeasurements(dateFrom, dateTo);
  // ensure temperatures/humidities are sorted ascending by date
  measurements.forEach(m => {
    if (m.temperatures) m.temperatures.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
    if (m.humidities) m.humidities.sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
  });
  measurements.sort((a, b) => (a.nodeId || '').localeCompare(b.nodeId || ''));
  buildMapsAndTimes(measurements);
  // reset sequence
  seqIndex = 0;
  updateAllDisplaysStatic();
}

// update displays immediately with last values (mode-sensitive)
function updateAllDisplaysStatic() {
  // if no globalTimes -> show last known
  if (!globalTimes.length) {
    // fallback to lasts
    for (const [nodeId, m] of measurementMap.entries()) {
      const boxes = document.getElementsByClassName(nodeId);
      if (boxes.length === 0) continue;
      for (const box of boxes) {
        const valEl = box.querySelector('.value');
        if (!valEl) continue;
        if (currentMode === 'temp') {
          const last = getLast(m.temperatures);
          if (last) {
            valEl.textContent = `${last.value} °C\n${minValue(m.temperatures)} °C/${maxValue(m.temperatures)} °C`;
            box.style.background = tempToColor(last.value, m);
            box.style.color = lumaFromColor(box.style.background) > 160 ? '#000' : '#fff';
          } else { valEl.textContent = '—'; box.style.background = '#eee'; box.style.color = '#000'; }
        } else {
          const last = getLast(m.humidities);
          if (last) {
            valEl.textContent = `${last.value} %\n${minValue(m.humidities)} %/${maxValue(m.humidities)} %`;
            box.style.background = humidityToColor(last.value);
            box.style.color = lumaFromColor(box.style.background) > 160 ? '#000' : '#fff';
          } else { valEl.textContent = '—'; box.style.background = '#eee'; box.style.color = '#000'; }
        }
      }
    }
    progressEl.value = 0;
    return;
  }
  // if we have a sequence, apply current index (or last)
  const idx = Math.min(seqIndex, globalTimes.length - 1);
  applyValuesAtIndex(idx);
}

// --- mode toggle handlers ---
btnTemp.addEventListener('click', () => {
  currentMode = 'temp';
  btnTemp.classList.add('active');
  btnHum.classList.remove('active');
  updateAllDisplaysStatic();
});
btnHum.addEventListener('click', () => {
  currentMode = 'hum';
  btnHum.classList.add('active');
  btnTemp.classList.remove('active');
  updateAllDisplaysStatic();
});

// --- play/pause logic ---
function startPlay() {
  if (playing || !globalTimes.length) return;
  playing = true;
  btnPlay.disabled = true;
  btnPause.disabled = false;
  playTimer = setInterval(() => {
    seqIndex++;
    if (seqIndex >= globalTimes.length) {
      seqIndex = globalTimes.length - 1;
      stopPlay();
      return;
    }
    applyValuesAtIndex(seqIndex);
  }, 250);
}

function stopPlay() {
  playing = false;
  btnPlay.disabled = false;
  btnPause.disabled = true;
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
}

btnPlay.addEventListener('click', () => startPlay());
btnPause.addEventListener('click', () => stopPlay());
btnBackward.addEventListener('click', () => {
  seqIndex = Math.max(0, seqIndex - 1);
  applyValuesAtIndex(seqIndex);
  stopPlay();
});
btnForward.addEventListener('click', () => {
  seqIndex = Math.min(globalTimes.length - 1, seqIndex + 1);
  applyValuesAtIndex(seqIndex);
  stopPlay();
});

// progress click/drag should jump in sequence
progressEl.addEventListener('input', (e) => {
  if (!globalTimes.length) return;
  const p = parseInt(e.target.value, 10);
  const idx = Math.round(p / 100 * Math.max(0, globalTimes.length - 1));
  seqIndex = idx;
  applyValuesAtIndex(seqIndex);
  stopPlay();
});


// --- modal chart on room click ---
container.addEventListener('click', (ev) => {
  // find the room element (closest with class 'room' and a node class)
  const room = ev.target.closest('.room');
  if (!room) return;
  // determine nodeId class: one of the classes among measurementMap keys
  const classes = Array.from(room.classList);
  const nodeId = classes.find(c => measurementMap.has(c));
  if (!nodeId) return;
  openModalForNode(nodeId);
});

function openModalForNode(nodeId) {
  modalNode = nodeId;
  modalDataset = 'temp';
  modalTitle.textContent = `Wykres — ${nodeId}`;
  toggleDatasetBtn.textContent = 'Pokaż Wilgotność';
  modal.classList.remove('hidden');
  renderModalChart();
}

modalClose.addEventListener('click', () => closeModal());
modal.addEventListener('click', (ev) => { if (ev.target === modal) closeModal(); });

function closeModal() {
  modal.classList.add('hidden');
  if (modalChart) { modalChart.destroy(); modalChart = null; }
  modalNode = null;
}

// toggle dataset (temp <-> hum)
toggleDatasetBtn.addEventListener('click', () => {
  modalDataset = modalDataset === 'temp' ? 'hum' : 'temp';
  toggleDatasetBtn.textContent = modalDataset === 'temp' ? 'Pokaż Wilgotność' : 'Pokaż Temperaturę';
  renderModalChart();
});

function renderModalChart() {
  if (!modalNode) return;
  const m = measurementMap.get(modalNode);
  if (!m) return;
  const ctx = modalChartCanvas.getContext('2d');
  if (modalChart) modalChart.destroy();
  const dateFrom = new Date(fromDatePicker.value);
  const dateTo = new Date(toDatePicker.value);
  if (modalDataset === 'temp') {
    const temperatures = (m.temperatures || []).filter(t => {
      const d = new Date(t.dateTime);
      console.info(`${dateFrom} - ${d} - ${dateTo}`);
      return d >= dateFrom && d <= dateTo;
    });
    const labels = temperatures.map(t => new Date(t.dateTime).toLocaleString());
    const data = temperatures.map(t => t.value);
    modalChart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets: [{ label: 'Temperatura', data, borderColor: 'rgba(255,99,132,1)', backgroundColor: 'rgba(255,99,132,0.15)', tension: 0.25 }] },
      options: { responsive: true, maintainAspectRatio: false }
    });
  } else {
    const humidities = (m.humidities || []).filter(t => {
      const d = new Date(t.dateTime);
      return d >= dateFrom && d <= dateTo;
    });
    const labels = humidities.map(t => new Date(t.dateTime).toLocaleString());
    const data = humidities.map(t => t.value);
    modalChart = new Chart(ctx, {
      type: 'line',
      data: { labels, datasets: [{ label: 'Wilgotność', data, borderColor: 'rgba(54,162,235,1)', backgroundColor: 'rgba(54,162,235,0.15)', tension: 0.25 }] },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}

function getBackgroundForHour(date) {
  const hour = date.getHours(); // 0–23
  // mapowanie: noc (0h) = 20% jasności, południe (12h) = 100% jasności
  const brightness = 20 + (Math.cos(hour * Math.PI / 12) * -1 + 1) * 40;
  // brightness w przedziale 20–100
  return `hsl(210, 30%, ${brightness}%)`;
}

function updateBackground(date) {
  const hour = date.getHours(); // 0–23
  const brightness = 20 + (Math.cos(hour * Math.PI / 12) * -1 + 1) * 40;
  const backgroundForHour = `hsl(210, 30%, ${brightness}%)`;
  document.querySelector(".container").style.background = backgroundForHour;  
  document.querySelector(".timestamp-display").style.color = brightness < 70 ? 'white' : 'black';
}

// --- initial load ---
(async function () {
  await loadForDatesFromInputs();
  updateAllDisplaysStatic();
})();

