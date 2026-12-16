import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { StructuredResumeExport } from '@/lib/types';

export type ExportFormat = 'pdf' | 'docx';

function sanitizeWinAnsi(text: string): string {
  // pdf-lib StandardFonts use WinAnsi encoding; replace unsupported Unicode characters safely
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizeWinAnsi(text);
  if (!safe) return [];

  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function exportResumeToPdf(
  resume: StructuredResumeExport
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612; // US Letter width in pt
  const pageHeight = 792;
  const marginX = 48;
  const marginY = 48;
  const contentWidth = pageWidth - marginX * 2;

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginY;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < marginY) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginY;
    }
  };

  const drawLines = (
    text: string,
    options: {
      font?: PDFFont;
      size?: number;
      color?: ReturnType<typeof rgb>;
      indent?: number;
      lineGap?: number;
      prefix?: string;
    } = {}
  ) => {
    const font = options.font ?? regularFont;
    const size = options.size ?? 10;
    const color = options.color ?? rgb(0.12, 0.14, 0.18);
    const indent = options.indent ?? 0;
    const lineGap = options.lineGap ?? 4;
    const fullText = options.prefix ? `${options.prefix}${text}` : text;

    const lines = wrapText(fullText, font, size, contentWidth - indent);
    for (const line of lines) {
      ensureSpace(size + lineGap);
      page.drawText(line, {
        x: marginX + indent,
        y: cursorY - size,
        size,
        font,
        color,
      });
      cursorY -= size + lineGap;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(26);
    cursorY -= 8;
    page.drawText(sanitizeWinAnsi(title.toUpperCase()), {
      x: marginX,
      y: cursorY - 11,
      size: 11,
      font: boldFont,
      color: rgb(0.08, 0.22, 0.42),
    });
    cursorY -= 15;
    page.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: pageWidth - marginX, y: cursorY },
      thickness: 0.75,
      color: rgb(0.78, 0.82, 0.88),
    });
    cursorY -= 8;
  };

  // Header
  if (resume.contact.name) {
    drawLines(resume.contact.name, {
      font: boldFont,
      size: 18,
      color: rgb(0.05, 0.1, 0.18),
      lineGap: 6,
    });
  }

  const contactParts = [
    resume.contact.email,
    resume.contact.phone,
    resume.contact.location,
    ...resume.contact.links,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    drawLines(contactParts.join('  |  '), {
      size: 9.5,
      color: rgb(0.32, 0.36, 0.42),
      lineGap: 6,
    });
  }

  if (resume.summary) {
    drawSectionHeading('Professional Summary');
    drawLines(resume.summary, { size: 10, lineGap: 4 });
  }

  if (resume.skills.length > 0) {
    drawSectionHeading('Technical Skills');
    drawLines(resume.skills.join('  •  ').replace(/•/g, '|'), {
      size: 9.8,
      lineGap: 4,
    });
  }

  if (resume.experience.length > 0) {
    drawSectionHeading('Experience');
    for (const exp of resume.experience) {
      drawLines(exp.heading, { font: boldFont, size: 10.5, lineGap: 4 });
      for (const bullet of exp.bullets) {
        drawLines(bullet, { size: 9.8, indent: 12, prefix: '- ', lineGap: 3.5 });
      }
      cursorY -= 4;
    }
  }

  if (resume.projects.length > 0) {
    drawSectionHeading('Projects');
    for (const proj of resume.projects) {
      drawLines(proj.heading, { font: boldFont, size: 10.5, lineGap: 4 });
      for (const bullet of proj.bullets) {
        drawLines(bullet, { size: 9.8, indent: 12, prefix: '- ', lineGap: 3.5 });
      }
      cursorY -= 4;
    }
  }

  if (resume.education.length > 0) {
    drawSectionHeading('Education');
    for (const ed of resume.education) {
      drawLines(ed, { size: 9.8, indent: 8, prefix: '- ', lineGap: 4 });
    }
  }

  if (resume.certifications.length > 0) {
    drawSectionHeading('Certifications');
    for (const cert of resume.certifications) {
      drawLines(cert, { size: 9.8, indent: 8, prefix: '- ', lineGap: 4 });
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

function makeDocxSectionHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 80 },
    border: {
      bottom: {
        color: 'CBD5E1',
        space: 3,
        style: BorderStyle.SINGLE,
        size: 6,
      },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 22,
        color: '1E3A8A',
      }),
    ],
  });
}

export async function exportResumeToDocx(
  resume: StructuredResumeExport
): Promise<Buffer> {
  const children: Paragraph[] = [];

  if (resume.contact.name) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: resume.contact.name,
            bold: true,
            size: 34,
            color: '0F172A',
          }),
        ],
      })
    );
  }

  const contactParts = [
    resume.contact.email,
    resume.contact.phone,
    resume.contact.location,
    ...resume.contact.links,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: contactParts.join('  |  '),
            size: 19,
            color: '475569',
          }),
        ],
      })
    );
  }

  if (resume.summary) {
    children.push(makeDocxSectionHeading('Professional Summary'));
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: resume.summary, size: 21 })],
      })
    );
  }

  if (resume.skills.length > 0) {
    children.push(makeDocxSectionHeading('Technical Skills'));
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: resume.skills.join(' | '), size: 20 })],
      })
    );
  }

  if (resume.experience.length > 0) {
    children.push(makeDocxSectionHeading('Experience'));
    for (const exp of resume.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [new TextRun({ text: exp.heading, bold: true, size: 22 })],
        })
      );
      for (const bullet of exp.bullets) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40 },
            children: [new TextRun({ text: bullet, size: 20 })],
          })
        );
      }
    }
  }

  if (resume.projects.length > 0) {
    children.push(makeDocxSectionHeading('Projects'));
    for (const proj of resume.projects) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [new TextRun({ text: proj.heading, bold: true, size: 22 })],
        })
      );
      for (const bullet of proj.bullets) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40 },
            children: [new TextRun({ text: bullet, size: 20 })],
          })
        );
      }
    }
  }

  if (resume.education.length > 0) {
    children.push(makeDocxSectionHeading('Education'));
    for (const ed of resume.education) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: [new TextRun({ text: ed, size: 20 })],
        })
      );
    }
  }

  if (resume.certifications.length > 0) {
    children.push(makeDocxSectionHeading('Certifications'));
    for (const cert of resume.certifications) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: [new TextRun({ text: cert, size: 20 })],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
