import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, PDFDict, PDFName, StandardFonts } from 'pdf-lib';

export const certificateTemplate='certificado_editavel Neuroverso SKY X.pdf';
export function validIssueDate(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T12:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value&&Number(value.slice(0,4))>=1900&&Number(value.slice(0,4))<=2100;
}
export async function createCertificatePdf(participant:string,date:string){
  if(!validIssueDate(date))throw new Error('Informe uma data válida.');
  const name=participant.normalize('NFC').trim().replace(/\s+/g,' ');
  if(name.length<2||name.length>150||/[\u0000-\u001f\u007f]/.test(name))throw new Error('Informe o nome completo, com até 150 caracteres.');
  const doc=await PDFDocument.load(await readFile(path.join(process.cwd(),certificateTemplate)));
  // The supplied template has stale AcroForm references after an editor save.
  // Reconnect its actual page widgets before filling, preserving their appearances.
  const acroForm=doc.catalog.lookup(PDFName.of('AcroForm'),PDFDict);
  const widgets=doc.getPages().flatMap(page=>page.node.Annots()?.asArray().filter(ref=>{
    const dict=doc.context.lookup(ref,PDFDict);
    return dict.get(PDFName.of('Subtype'))===PDFName.of('Widget')&&dict.has(PDFName.of('FT'));
  })||[]);
  acroForm.set(PDFName.of('Fields'),doc.context.obj(widgets));
  acroForm.delete(PDFName.of('NeedAppearances'));
  const font=await doc.embedFont(StandardFonts.HelveticaBold);
  const supported=new Set(font.getCharacterSet());
  if([...name].some(c=>!supported.has(c.codePointAt(0)!)))throw new Error('O nome contém um caractere não disponível na fonte do certificado.');
  const form=doc.getForm(),participantField=form.getTextField('participante');
  const width=participantField.acroField.getWidgets()[0].getRectangle().width-16;
  const size=Math.min(29,width/font.widthOfTextAtSize(name,1));
  if(size<10)throw new Error('O nome não cabe no campo do certificado. Confira o preenchimento.');
  participantField.setText(name);participantField.setFontSize(size);participantField.updateAppearances(font);
  const dateField=form.getTextField('local_data');
  const formatted=new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
  dateField.setText(`Rio das Ostras, ${formatted}.`);
  dateField.updateAppearances(await doc.embedFont(StandardFonts.Helvetica));
  // Flatten the existing appearances, including the template's signature artwork.
  // This is PDF generation, not a new cryptographic signature.
  form.flatten({updateFieldAppearances:false});
  doc.setTitle(`Certificado — ${name}`);doc.setSubject('Programa Neuroverso Educacional');
  return Buffer.from(await doc.save());
}
