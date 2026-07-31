(function(){
  "use strict";

  // ---------- constants ----------
  const MM_PER_IN = 25.4;
  const PRESETS = {
    "35x45": {w:35, h:45, unit:"mm"},
    "51x51": {w:50, h:50, unit:"mm"},
    "33x48": {w:33, h:48, unit:"mm"},
    "51x51b": {w:2, h:2, unit:"in"},
  };
  const PAPER_PRESETS = {
    "4x6": {w:6, h:4},
    "5x7": {w:7, h:5},
    "a4": {w:297/MM_PER_IN, h:210/MM_PER_IN},
  };

  // ---------- state ----------
  let sourceImg = null;       // loaded HTMLImageElement
  let displayScale = 1;       // scale from natural image px -> displayed canvas px
  let crop = {x:0,y:0,w:0,h:0}; // in DISPLAYED canvas coordinates
  let croppedCanvas = null;   // locked, final passport photo canvas (px sized for DPI)
  let dragMode = null;        // 'move' | 'resize' | null
  let dragStart = null;

  // ---------- DOM ----------
  const cropCanvas = document.getElementById('cropCanvas');
  const cctx = cropCanvas.getContext('2d');
  const dropzone = document.getElementById('dropzone');
  const emptyMsg = document.getElementById('emptyMsg');
  const fileInput = document.getElementById('fileInput');
  const fileBtn = document.getElementById('fileBtn');
  const cropDims = document.getElementById('cropDims');
  const lockCropBtn = document.getElementById('lockCropBtn');
  const clearImgBtn = document.getElementById('clearImgBtn');

  const presetSelect = document.getElementById('presetSelect');
  const targetW = document.getElementById('targetW');
  const targetH = document.getElementById('targetH');
  const unitSelect = document.getElementById('unitSelect');

  const paperPreset = document.getElementById('paperPreset');
  const paperW = document.getElementById('paperW');
  const paperH = document.getElementById('paperH');
  const copiesInput = document.getElementById('copiesInput');
  const marginInput = document.getElementById('marginInput');
  const gutterInput = document.getElementById('gutterInput');
  const guideStyle = document.getElementById('guideStyle');
  const dpiSelect = document.getElementById('dpiSelect');
  const dpiStatus = document.getElementById('dpiStatus');

  const capacityBar = document.getElementById('capacityBar');
  const sheetCanvas = document.getElementById('sheetCanvas');
  const sctx = sheetCanvas.getContext('2d');
  const sheetsStrip = document.getElementById('sheetsStrip');
  const printBtn = document.getElementById('printBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const rebuildBtn = document.getElementById('rebuildBtn');
  const pageInfo = document.getElementById('pageInfo');

  // ---------- helpers ----------
  function targetMM(){
    let w = parseFloat(targetW.value)||1;
    let h = parseFloat(targetH.value)||1;
    if(unitSelect.value === 'in'){ w*=MM_PER_IN; h*=MM_PER_IN; }
    return {w,h};
  }
  function mmToPx(mm, dpi){ return Math.round(mm/MM_PER_IN*dpi); }
  function currentDPI(){ return parseInt(dpiSelect.value,10); }

  // ---------- image loading ----------
  function loadImage(fileOrBlob){
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = function(){
      sourceImg = img;
      URL.revokeObjectURL(url);
      initCropStage();
    };
    img.src = url;
  }

  window.addEventListener('paste', function(e){
    const items = (e.clipboardData || window.clipboardData).items;
    for(const item of items){
      if(item.type.indexOf('image') !== -1){
        const blob = item.getAsFile();
        loadImage(blob);
        e.preventDefault();
        break;
      }
    }
  });

  fileBtn.addEventListener('click', ()=> fileInput.click());
  fileInput.addEventListener('change', (e)=>{
    if(e.target.files && e.target.files[0]) loadImage(e.target.files[0]);
  });
  dropzone.addEventListener('dragover', (e)=>{ e.preventDefault(); });
  dropzone.addEventListener('drop', (e)=>{
    e.preventDefault();
    if(e.dataTransfer.files && e.dataTransfer.files[0]) loadImage(e.dataTransfer.files[0]);
  });

  // ---------- crop stage ----------
  function initCropStage(){
    emptyMsg.style.display = 'none';
    dropzone.classList.add('has-image');

    const maxW = 520, maxH = 480;
    displayScale = Math.min(maxW/sourceImg.naturalWidth, maxH/sourceImg.naturalHeight, 1);
    cropCanvas.width = Math.round(sourceImg.naturalWidth*displayScale);
    cropCanvas.height = Math.round(sourceImg.naturalHeight*displayScale);

    // initial crop box: centered, largest that fits, matching aspect
    const {w:tw, h:th} = targetMM();
    const aspect = tw/th;
    let cw = cropCanvas.width*0.7;
    let ch = cw/aspect;
    if(ch > cropCanvas.height*0.9){ ch = cropCanvas.height*0.9; cw = ch*aspect; }
    crop = {
      x: (cropCanvas.width-cw)/2,
      y: (cropCanvas.height-ch)/2,
      w: cw, h: ch
    };

    lockCropBtn.disabled = false;
    clearImgBtn.disabled = false;
    pageInfo.textContent = `photo loaded — ${sourceImg.naturalWidth}×${sourceImg.naturalHeight}px source`;
    drawCropStage();
  }

  function drawCropStage(){
    if(!sourceImg) return;
    cctx.clearRect(0,0,cropCanvas.width,cropCanvas.height);
    cctx.drawImage(sourceImg,0,0,cropCanvas.width,cropCanvas.height);

    // dim outside crop
    cctx.fillStyle = 'rgba(33,31,29,0.45)';
    cctx.fillRect(0,0,cropCanvas.width,crop.y); // top
    cctx.fillRect(0,crop.y+crop.h,cropCanvas.width,cropCanvas.height-(crop.y+crop.h)); // bottom
    cctx.fillRect(0,crop.y,crop.x,crop.h); // left
    cctx.fillRect(crop.x+crop.w,crop.y,cropCanvas.width-(crop.x+crop.w),crop.h); // right

    // crop box border
    cctx.strokeStyle = '#2563EB'; // Changed to a nice blue
    cctx.lineWidth = 2;
    cctx.strokeRect(crop.x, crop.y, crop.w, crop.h);

    // rule-of-thirds guide
    cctx.strokeStyle = 'rgba(255,255,255,0.55)';
    cctx.lineWidth = 1;
    for(let i=1;i<3;i++){
      const gx = crop.x + crop.w*i/3;
      cctx.beginPath(); cctx.moveTo(gx, crop.y); cctx.lineTo(gx, crop.y+crop.h); cctx.stroke();
      const gy = crop.y + crop.h*i/3;
      cctx.beginPath(); cctx.moveTo(crop.x, gy); cctx.lineTo(crop.x+crop.w, gy); cctx.stroke();
    }

    // resize handle (bottom-right)
    cctx.fillStyle = '#2563EB'; // Changed to blue
    cctx.fillRect(crop.x+crop.w-9, crop.y+crop.h-9, 9, 9);

    const {w:tw,h:th} = targetMM();
    const unit = unitSelect.value;
    const dispW = unit==='in' ? (tw/MM_PER_IN).toFixed(2) : tw.toFixed(1);
    const dispH = unit==='in' ? (th/MM_PER_IN).toFixed(2) : th.toFixed(1);
    cropDims.textContent = `target ${dispW}×${dispH} ${unit} · crop box ${Math.round(crop.w/displayScale)}×${Math.round(crop.h/displayScale)} src px`;
  }

  function handleAt(px,py){
    const hs = 14;
    return Math.abs(px-(crop.x+crop.w)) < hs && Math.abs(py-(crop.y+crop.h)) < hs;
  }
  function insideCrop(px,py){
    return px>=crop.x && px<=crop.x+crop.w && py>=crop.y && py<=crop.y+crop.h;
  }
  function canvasPos(e){
    const r = cropCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x:(clientX-r.left)*(cropCanvas.width/r.width), y:(clientY-r.top)*(cropCanvas.height/r.height) };
  }

  function onDown(e){
    if(!sourceImg) return;
    const p = canvasPos(e);
    if(handleAt(p.x,p.y)){ dragMode='resize'; }
    else if(insideCrop(p.x,p.y)){ dragMode='move'; }
    else return;
    dragStart = {x:p.x, y:p.y, crop:{...crop}};
    e.preventDefault();
  }
  function onMove(e){
    if(!dragMode) return;
    const p = canvasPos(e);
    const dx = p.x-dragStart.x, dy = p.y-dragStart.y;
    const {w:tw,h:th} = targetMM();
    const aspect = tw/th;

    if(dragMode==='move'){
      let nx = dragStart.crop.x+dx, ny = dragStart.crop.y+dy;
      nx = Math.max(0, Math.min(cropCanvas.width-crop.w, nx));
      ny = Math.max(0, Math.min(cropCanvas.height-crop.h, ny));
      crop.x = nx; crop.y = ny;
    } else if(dragMode==='resize'){
      let nw = dragStart.crop.w + dx;
      nw = Math.max(30, Math.min(nw, cropCanvas.width-crop.x, (cropCanvas.height-crop.y)*aspect));
      crop.w = nw; crop.h = nw/aspect;
    }
    drawCropStage();
  }
  function onUp(){ dragMode=null; }

  cropCanvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  cropCanvas.addEventListener('touchstart', onDown, {passive:false});
  window.addEventListener('touchmove', onMove, {passive:false});
  window.addEventListener('touchend', onUp);

  function onTargetChange(){
    if(!sourceImg) return;
    const {w:tw,h:th} = targetMM();
    const aspect = tw/th;
    crop.h = crop.w/aspect;
    if(crop.y+crop.h > cropCanvas.height){ crop.h = cropCanvas.height-crop.y; crop.w = crop.h*aspect; }
    drawCropStage();
  }
  targetW.addEventListener('input', onTargetChange);
  targetH.addEventListener('input', onTargetChange);
  unitSelect.addEventListener('change', onTargetChange);

  presetSelect.addEventListener('change', ()=>{
    const val = presetSelect.value;
    if(val === 'custom') return;
    const p = PRESETS[val];
    unitSelect.value = p.unit;
    targetW.value = p.w;
    targetH.value = p.h;
    onTargetChange();
  });
  [targetW,targetH,unitSelect].forEach(el=>{
    el.addEventListener('input', ()=>{ presetSelect.value='custom'; });
  });

  clearImgBtn.addEventListener('click', ()=>{
    sourceImg = null;
    cctx.clearRect(0,0,cropCanvas.width,cropCanvas.height);
    emptyMsg.style.display='block';
    dropzone.classList.remove('has-image');
    lockCropBtn.disabled = true;
    clearImgBtn.disabled = true;
    croppedCanvas = null;
    updateSheetAvailability();
    pageInfo.textContent = 'no photo loaded';
  });

  // ---------- lock crop -> build final passport photo canvas ----------
  lockCropBtn.addEventListener('click', ()=>{
    const {w:tw,h:th} = targetMM();
    const dpi = currentDPI();
    const outW = mmToPx(tw,dpi), outH = mmToPx(th,dpi);

    const sx = crop.x/displayScale, sy = crop.y/displayScale;
    const sw = crop.w/displayScale, sh = crop.h/displayScale;

    const out = document.createElement('canvas');
    out.width = outW; out.height = outH;
    const octx = out.getContext('2d');
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, outW, outH);
    croppedCanvas = out;

    pageInfo.textContent = `crop locked — final photo ${outW}×${outH}px @ ${dpi} DPI`;
    updateSheetAvailability();
    buildSheet();
  });

  // ---------- sheet / paper layout ----------
  function paperInInches(){
    return { w: parseFloat(paperW.value)||4, h: parseFloat(paperH.value)||6 };
  }
  paperPreset.addEventListener('change', ()=>{
    const val = paperPreset.value;
    if(val==='custom') return;
    const p = PAPER_PRESETS[val];
    paperW.value = p.w.toFixed(2);
    paperH.value = p.h.toFixed(2);
    buildSheet();
  });
  [paperW,paperH].forEach(el=> el.addEventListener('input', ()=>{ paperPreset.value='custom'; buildSheet(); }));
  [copiesInput, marginInput, gutterInput, guideStyle, dpiSelect].forEach(el=>{
    el.addEventListener('input', buildSheet);
    el.addEventListener('change', buildSheet);
  });
  rebuildBtn.addEventListener('click', buildSheet);

  function updateSheetAvailability(){
    const ready = !!croppedCanvas;
    printBtn.disabled = !ready;
    downloadBtn.disabled = !ready;
    rebuildBtn.disabled = !ready;
  }

  function computeGrid(paperWmm, paperHmm, photoWmm, photoHmm, marginMm, gutterMm){
    const availW = paperWmm - 2*marginMm;
    const availH = paperHmm - 2*marginMm;
    const cols = Math.max(0, Math.floor((availW + gutterMm) / (photoWmm + gutterMm)));
    const rows = Math.max(0, Math.floor((availH + gutterMm) / (photoHmm + gutterMm)));
    return { cols, rows, capacity: cols*rows };
  }

  function buildSheet(){
    if(!croppedCanvas){
      capacityBar.textContent = 'Paste a photo and set a crop to build the sheet.';
      capacityBar.classList.remove('warn');
      sctx.clearRect(0,0,sheetCanvas.width,sheetCanvas.height);
      sheetsStrip.innerHTML='';
      return;
    }
    const dpi = currentDPI();
    dpiStatus.textContent = dpi + ' DPI';
    const {w:paperWin, h:paperHin} = paperInInches();
    const paperWmm = paperWin*MM_PER_IN, paperHmm = paperHin*MM_PER_IN;
    const {w:photoWmm, h:photoHmm} = targetMM();
    const marginMm = parseFloat(marginInput.value)||0;
    const gutterMm = parseFloat(gutterInput.value)||0;
    const copies = Math.max(1, parseInt(copiesInput.value,10)||1);

    const {cols, rows, capacity} = computeGrid(paperWmm,paperHmm,photoWmm,photoHmm,marginMm,gutterMm);

    if(capacity<=0){
      capacityBar.textContent = 'Photo size + margins do not fit this paper. Reduce margins or choose larger paper.';
      capacityBar.classList.add('warn');
      sctx.clearRect(0,0,sheetCanvas.width,sheetCanvas.height);
      sheetsStrip.innerHTML='';
      return;
    }

    const sheetsNeeded = Math.ceil(copies/capacity);
    capacityBar.classList.toggle('warn', false);
    capacityBar.innerHTML = `grid <b>${cols}×${rows}</b> = ${capacity} per sheet &nbsp;·&nbsp; ${copies} copies &nbsp;·&nbsp; <b>${sheetsNeeded}</b> sheet${sheetsNeeded>1?'s':''} needed`;

    const paperPxW = mmToPx(paperWmm,dpi), paperPxH = mmToPx(paperHmm,dpi);
    const marginPx = mmToPx(marginMm,dpi), gutterPx = mmToPx(gutterMm,dpi);
    const photoPxW = croppedCanvas.width, photoPxH = croppedCanvas.height;

    const gridPxW = cols*photoPxW + (cols-1)*gutterPx;
    const gridPxH = rows*photoPxH + (rows-1)*gutterPx;
    const offsetX = (paperPxW-gridPxW)/2;
    const offsetY = (paperPxH-gridPxH)/2;

    const sheetCanvases = [];
    let remaining = copies;
    for(let s=0; s<sheetsNeeded; s++){
      const full = document.createElement('canvas');
      full.width = paperPxW; full.height = paperPxH;
      const fctx = full.getContext('2d');
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(0,0,paperPxW,paperPxH);

      let placed = 0;
      outer:
      for(let r=0;r<rows;r++){
        for(let c=0;c<cols;c++){
          if(placed>=remaining) break outer;
          const x = offsetX + c*(photoPxW+gutterPx);
          const y = offsetY + r*(photoPxH+gutterPx);
          fctx.drawImage(croppedCanvas, x, y);
          
          // Draw prominent black border around each photo
          fctx.strokeStyle = '#000000';
          fctx.lineWidth = Math.max(6, Math.round(dpi / 25)); // ~12px at 300 DPI for bold visibility
          fctx.strokeRect(x, y, photoPxW, photoPxH);

          drawCutGuide(fctx, x, y, photoPxW, photoPxH);
          placed++;
        }
      }
      remaining -= placed;
      sheetCanvases.push(full);
    }

    const previewMaxW = 420;
    const scale = Math.min(previewMaxW/paperPxW, 640/paperPxH);
    sheetCanvas.width = Math.round(paperPxW*scale);
    sheetCanvas.height = Math.round(paperPxH*scale);
    sctx.clearRect(0,0,sheetCanvas.width,sheetCanvas.height);
    sctx.drawImage(sheetCanvases[0],0,0,sheetCanvas.width,sheetCanvas.height);

    sheetsStrip.innerHTML='';
    sheetCanvases.forEach((full,i)=>{
      const wrap = document.createElement('div');
      wrap.className='thumb';
      const c = document.createElement('canvas');
      const tscale = 70/full.width;
      c.width = 70; c.height = Math.round(full.height*tscale);
      c.getContext('2d').drawImage(full,0,0,c.width,c.height);
      const label = document.createElement('div');
      label.className='label';
      label.textContent = `sheet ${i+1}/${sheetCanvases.length}`;
      wrap.appendChild(c); wrap.appendChild(label);
      sheetsStrip.appendChild(wrap);
    });

    window._cutlineSheets = sheetCanvases;
  }

  function drawCutGuide(ctx,x,y,w,h){
    const style = guideStyle.value;
    if(style==='none') return;
    ctx.strokeStyle = '#B9B2A0';
    ctx.lineWidth = 1;
    if(style==='dashed'){
      ctx.setLineDash([4,4]);
      ctx.strokeRect(x,y,w,h);
      ctx.setLineDash([]);
    } else if(style==='ticks'){
      const t = 10;
      const corners = [[x,y],[x+w,y],[x,y+h],[x+w,y+h]];
      corners.forEach(([cx,cy])=>{
        ctx.beginPath();
        ctx.moveTo(cx-((cx===x)?0:t), cy);
        ctx.lineTo(cx+((cx===x)?t:0), cy);
        ctx.moveTo(cx, cy-((cy===y)?0:t));
        ctx.lineTo(cx, cy+((cy===y)?t:0));
        ctx.stroke();
      });
    }
  }

  // ---------- export ----------
  downloadBtn.addEventListener('click', ()=>{
    const sheets = window._cutlineSheets || [];
    sheets.forEach((full,i)=>{
      const a = document.createElement('a');
      a.download = `cutline-sheet-${i+1}.png`;
      a.href = full.toDataURL('image/png');
      a.click();
    });
  });

  printBtn.addEventListener('click', ()=>{
    const sheets = window._cutlineSheets || [];
    if(!sheets.length) return;
    let {w:paperWin, h:paperHin} = paperInInches();
    paperWin = Math.round(paperWin*100)/100;
    paperHin = Math.round(paperHin*100)/100;

    const objectUrls = [];
    const blobPromises = sheets.map(full=>{
      return new Promise((resolve)=>{
        full.toBlob(blob=>{
          const url = URL.createObjectURL(blob);
          objectUrls.push(url);
          resolve(url);
        }, 'image/png');
      });
    });

    Promise.all(blobPromises).then(urls=>{
      const win = window.open('', '_blank');
      if(!win){
        alert('Unable to open print window — please allow popups for this site.');
        setTimeout(()=> objectUrls.forEach(u=> URL.revokeObjectURL(u)), 5000);
        return;
      }

      const isLandscape = paperWin > paperHin;
      const orientation = isLandscape ? 'landscape' : 'portrait';

      const css = `
        @page {
          size: ${paperWin}in ${paperHin}in ${orientation};
          margin: 0 !important;
        }
        html, body {
          width: ${paperWin}in;
          height: ${paperHin}in;
          margin: 0 !important;
          padding: 0 !important;
          background: #fff;
          overflow: hidden;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .print-page {
          width: ${paperWin}in;
          height: ${paperHin}in;
          display: block;
          page-break-after: always;
          page-break-inside: avoid;
        }
        img {
          width: ${paperWin}in !important;
          height: ${paperHin}in !important;
          display: block;
          margin: 0;
          object-fit: fill;
        }
      `;

      let html = '<!doctype html><html><head><meta charset="utf-8"><title>Print — Cutline</title>';
      html += '<style>' + css + '</style>';
      html += '</head><body>';
      urls.forEach(url=>{
        html += '<div class="print-page"><img src="' + url + '"></div>';
      });
      html += `<script>
        window.onload = function(){
          setTimeout(function(){ 
            try{ 
              window.focus(); 
              window.print(); 
            }catch(e){} 
          }, 250);
        };
      <\/script>`;
      html += '</body></html>';

      win.document.open();
      win.document.write(html);
      win.document.close();

      setTimeout(()=> objectUrls.forEach(u=> URL.revokeObjectURL(u)), 20000);
    });
  });

})();
