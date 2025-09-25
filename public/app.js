(async function(){
  const container = document.getElementById('container');
  
  const now = new Date();
  const dateTo = now.toISOString();
  const fromDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
  const dateFrom = fromDate.toISOString();

  //set initial  dates in date pickers
  const fromDatePicker =  document.getElementById('fromDate');
  const toDatePicker = document.getElementById('toDate');
  fromDatePicker.value = dateFrom.split('T')[0].slice(10);
  toDatePicker.value = dateTo.split('T')[0].slice(10);

  async function fetchMeasurements() {
    try {
      const resp = await fetch(`/api/measurements?dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`);
      if (!resp.ok) throw new Error('Network error');
      const data = await resp.json();
      return data.measurements || [];
    } catch (e) {
      console.error('fetchMeasurements error', e);
      return [];
    }
  }

  const measurements = await fetchMeasurements();
  measurements.sort((a,b) => (a.nodeId||'').localeCompare(b.nodeId||''));
  console.info(measurements);

  function getLastTemp(node) {
    if (!node || !node.temperatures || node.temperatures.length === 0) return null;
    const last = node.temperatures.reduce((acc, t) => (new Date(t.dateTime) > new Date(acc.dateTime) ? t : acc), node.temperatures[0]);
    return last.value;
  }

  function getMinTemp(node) {
    if (!node || !node.temperatures || node.temperatures.length === 0) return null;
    const tempValues =  node.temperatures.map(t => t.value);    
    const min = Math.min(...tempValues);
    return min;
  }

  function getMaxTemp(node) {
    if (!node || !node.temperatures || node.temperatures.length === 0) return null;
    const tempValues = node.temperatures.map(t => t.value);
    const max = Math.max(...tempValues);
    return max;
  }

  const lastTemps = measurements.map(m => getLastTemp(m)).filter(v => v !== null && v !== undefined);
  const tempMin = lastTemps.length ? Math.min(...lastTemps) : 0;
  const tempMax = lastTemps.length ? Math.max(...lastTemps) : 40;

  function tempToColor(temp) {
    if (temp === null || temp === undefined) return '#888';
    const min = tempMin;
    const max = tempMax === min ? min + 1 : tempMax;
    const norm = (temp - min) / (max - min);
    const hue = Math.round((1 - norm) * 240);
    return `hsl(${hue} 70% 50%)`;
  }

  for (let i = 0; i < measurements.length; i++){
    const measurment = measurements[i];
    const boxes = document.getElementsByClassName(measurment.nodeId);    

    if(boxes.length === 0){
      continue;
    }

    const lastTemp = getLastTemp(measurment);
    const maxTemp = getMaxTemp(measurment);
    const minTemp = getMinTemp(measurment);
    const tempString = `${lastTemp} °C
    \n\r${minTemp} °C/${maxTemp} °C`;
    const color = tempToColor(lastTemp);    
    for(let box of boxes){
      box.style.backgroundColor = color;
      box.style.color = (lumaFromColor(color) > 160) ? '#000' : '#fff';

      //temperature
      const temperatures = box.getElementsByClassName('temperature');
      
      if(temperatures.length  > 0){
        temperatures[0].textContent = tempString;
      }

      //chart
      const canvases = box.getElementsByTagName('canvas');
      
      if(canvases.length > 0){
        const canvas = canvases[0];
        new Chart(canvas, {
          type: 'line',
          data: {
            labels: measurment.temperatures.map(t => t.dateTime),
            datasets: [{
              label: "Measurements",
              data: measurment.temperatures.map(t => t.value),
              borderColor: "rgba(75, 192, 192, 1)",
              backgroundColor: "rgba(75, 192, 192, 0.2)",
              tension: 0.3 // 👈 makes the line smooth
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { display: false }, y: { display: false } }
          }
        });
      }
    }    
  }  

  function lumaFromColor(hsl) {
    const tmp = document.createElement('div');
    tmp.style.display = 'none';
    tmp.style.color = hsl;
    document.body.appendChild(tmp);
    const cs = getComputedStyle(tmp).color;
    document.body.removeChild(tmp);
    const match = cs.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return 0;
    const r = +match[1], g = +match[2], b = +match[3];
    return 0.299*r + 0.587*g + 0.114*b;
  }
})();