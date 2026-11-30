'use client';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import type { Material } from './portal-data';

export default function PdfPreview({material,initialPage,onPage,sourceUrl}:{material:Pick<Material,'id'|'title'>;initialPage:number;onPage:(page:number)=>void;sourceUrl?:string}) {
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[page,setPage]=useState(initialPage),[zoom,setZoom]=useState(1),[error,setError]=useState(''),[loading,setLoading]=useState(true),[text,setText]=useState('');
  const canvas=useRef<HTMLCanvasElement>(null),container=useRef<HTMLDivElement>(null),callback=useRef(onPage),startPage=useRef(initialPage);
  const [width,setWidth]=useState(800);
  callback.current=onPage;
  useEffect(()=>{
    const observer=new ResizeObserver(entries=>setWidth(Math.max(200,entries[0].contentRect.width-32)));
    if(container.current)observer.observe(container.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    let cancelled=false;let task:ReturnType<typeof import('pdfjs-dist')['getDocument']>|undefined;
    async function load(){
      try {
        const lib=await import('pdfjs-dist');
        lib.GlobalWorkerOptions.workerSrc='/pdfjs/pdf.worker.min.mjs';
        if(cancelled)return;
        task=lib.getDocument({url:sourceUrl||`/api/files?id=${encodeURIComponent(material.id)}`,cMapUrl:'/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/pdfjs/standard_fonts/',wasmUrl:'/pdfjs/wasm/'});
        const doc=await task.promise;
        if(cancelled)return;
        setPage(Math.min(Math.max(1,startPage.current),doc.numPages));setPdf(doc);
      }catch{if(!cancelled){setError('Não foi possível abrir este PDF. Verifique o arquivo e tente novamente.');setLoading(false);}}
    }
    void load();return ()=>{cancelled=true;void task?.destroy();};
  },[material.id,sourceUrl]);
  useEffect(()=>{
    if(!pdf)return;
    let cancelled=false;let task:ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']>|undefined;
    setLoading(true);setError('');
    async function render(){
      try {
        const sheet=await pdf!.getPage(page);if(cancelled||!canvas.current)return;
        const viewport=sheet.getViewport({scale:1});const scale=Math.min(width/viewport.width,1.6)*zoom;
        const display=sheet.getViewport({scale}),ratio=Math.min(window.devicePixelRatio||1,2);
        canvas.current.width=Math.floor(display.width*ratio);canvas.current.height=Math.floor(display.height*ratio);
        canvas.current.style.width=`${display.width}px`;canvas.current.style.height=`${display.height}px`;
        task=sheet.render({canvas:canvas.current,viewport:display,transform:ratio===1?undefined:[ratio,0,0,ratio,0,0]});
        await task.promise;if(cancelled)return;
        callback.current(page);setLoading(false);
        const content=await sheet.getTextContent();if(!cancelled)setText(content.items.map(i=>'str' in i?i.str:'').join(' '));
      }catch(e){if(!cancelled&&(e as Error).name!=='RenderingCancelledException'){setLoading(false);setError('Não foi possível exibir esta página.');}}
    }
    void render();return ()=>{cancelled=true;task?.cancel();};
  },[pdf,page,width,zoom]);
  return <section className="pdf-preview" aria-label={`Visualizador de ${material.title}`}>
    <div className="pdf-toolbar"><div><button aria-label="Página anterior" disabled={!pdf||page<=1||loading} onClick={()=>setPage(p=>p-1)}><ChevronLeft/></button><label>Página <input aria-label="Número da página" type="number" min={1} max={pdf?.numPages||1} value={page} disabled={!pdf||loading} onChange={e=>{const n=Number(e.target.value);if(pdf&&n>=1&&n<=pdf.numPages)setPage(Math.floor(n));}}/> de {pdf?.numPages||'…'}</label><button aria-label="Próxima página" disabled={!pdf||page>=pdf.numPages||loading} onClick={()=>setPage(p=>p+1)}><ChevronRight/></button></div><div><button aria-label="Diminuir zoom" disabled={zoom<=0.6} onClick={()=>setZoom(z=>Math.max(0.6,z-0.2))}><ZoomOut/></button><span>{Math.round(zoom*100)}%</span><button aria-label="Aumentar zoom" disabled={zoom>=2} onClick={()=>setZoom(z=>Math.min(2,z+0.2))}><ZoomIn/></button></div></div>
    {error&&<p role="alert" className="portal-error">{error} <a href={sourceUrl||`/api/files?id=${material.id}`} target="_blank" rel="noreferrer">Abrir arquivo original</a></p>}
    <div className="pdf-canvas" ref={container} aria-busy={loading}>{loading&&<p role="status">Carregando página…</p>}<canvas ref={canvas} aria-label={`Página ${page}`} role="img"/></div>
    {text&&<details className="pdf-text"><summary>Texto da página para leitura acessível</summary><p>{text}</p></details>}
  </section>;
}
