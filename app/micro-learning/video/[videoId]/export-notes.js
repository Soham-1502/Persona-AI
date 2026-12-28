import { clock } from "@/lib/video-lesson";

const fileName = (title, ending) => `${title.replace(/[^a-zA-Z0-9]/g, "_")}_Notes.${ending}`;

export async function exportPdf(notes, title) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();

  doc.setFontSize(16);
  doc.text(title, 10, 15);
  doc.setFontSize(10);
  doc.text(`Exported: ${new Date().toLocaleString()}`, 10, 25);

  let y = 40;
  for (const note of notes) {
    if (y > 270) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(11);
    doc.setFont(undefined, "bold");
    doc.text(`[${clock(note.seconds)}]`, 10, y);
    doc.setFont(undefined, "normal");
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(note.text, 180);
    doc.text(lines, 30, y);
    y += lines.length * 6 + 10;
  }
  doc.save(fileName(title, "pdf"));
}

export async function exportWord(notes, title) {
  const [{ Document, Packer, Paragraph, TextRun }, { saveAs }] = await Promise.all([import("docx"), import("file-saver")]);
  const children = [
    new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 32 })] }),
    new Paragraph({
      children: [new TextRun({ text: `Exported: ${new Date().toLocaleString()}`, color: "808080", size: 18 })],
      spacing: { after: 300 },
    }),
    ...notes.map(
      (note) =>
        new Paragraph({
          children: [new TextRun({ text: `[${clock(note.seconds)}]  `, bold: true, size: 22 }), new TextRun({ text: note.text, size: 22 })],
          spacing: { after: 200 },
        }),
    ),
  ];
  const blob = await Packer.toBlob(new Document({ sections: [{ properties: {}, children }] }));
  saveAs(blob, fileName(title, "docx"));
}
