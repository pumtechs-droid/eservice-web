"use client";

import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import pptxgen from "pptxgenjs";
import { useState } from "react";

type ReportSection = {
  title: string;
  items: { label: string; value: string }[];
};

export type AnalyticsReport = {
  generatedAt: string;
  metrics: { label: string; value: string }[];
  sections: ReportSection[];
};

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function chartValue(value: string) {
  return Number(value.replace(/[^\d.-]/g, "")) || 0;
}

function drawVideoFrame(
  context: CanvasRenderingContext2D,
  report: AnalyticsReport,
  sectionIndex: number,
  frameNumber: number,
  progress: number,
) {
  const width = context.canvas.width;
  const height = context.canvas.height;
  const section = sectionIndex > 0 ? report.sections[sectionIndex - 1] : undefined;
  const navy = "#082654";

  context.fillStyle = "#f4f7fb";
  context.fillRect(0, 0, width, height);
  context.fillStyle = navy;
  context.fillRect(0, 0, width, 16);
  context.fillStyle = "#102f5e";
  context.font = "bold 42px Arial";
  context.fillText("E-SERVICE HUB", 72, 94);
  context.fillStyle = "#52627a";
  context.font = "24px Arial";
  context.fillText("Analytics and reports", 72, 132);

  if (sectionIndex === 0) {
    context.fillStyle = "#ffffff";
    context.fillRect(72, 184, width - 144, height - 250);
    context.save();
    context.globalAlpha = progress;
    context.fillStyle = navy;
    context.font = "bold 30px Arial";
    context.fillText("Key indicators", 104, 232);
    const columnWidth = (width - 220) / 2;
    report.metrics.forEach((metric, index) => {
      const x = 104 + (index % 2) * columnWidth;
      const y = 278 + Math.floor(index / 2) * 78;
      context.fillStyle = "#63738a";
      context.font = "20px Arial";
      context.fillText(metric.label, x, y);
      context.fillStyle = navy;
      context.font = "bold 27px Arial";
      context.fillText(metric.value, x, y + 34);
    });
    context.restore();
  } else if (section) {
    context.fillStyle = "#ffffff";
    context.fillRect(72, 184, width - 144, height - 250);
    context.fillStyle = navy;
    context.font = "bold 30px Arial";
    context.fillText(section.title, 104, 232);
    const values = section.items.slice(0, 8);
    const maximum = Math.max(1, ...values.map((item) => chartValue(item.value)));
    values.forEach((item, index) => {
      const y = 286 + index * 46;
      const value = chartValue(item.value);
      const barWidth = Math.max(4, ((width - 430) * value * progress) / maximum);
      context.fillStyle = "#52627a";
      context.font = "19px Arial";
      context.fillText(item.label.slice(0, 32), 104, y + 22);
      context.fillStyle = "#dce5f1";
      context.fillRect(430, y, width - 560, 24);
      context.fillStyle = "#1c75bc";
      context.fillRect(430, y, Math.min(width - 560, barWidth), 24);
      context.fillStyle = navy;
      context.textAlign = "right";
      context.fillText(item.value, width - 104, y + 22);
      context.textAlign = "left";
    });
  }

  context.fillStyle = "#63738a";
  context.font = "16px Arial";
  context.fillText(
    `Report generated ${report.generatedAt}   |   ${frameNumber + 1} / ${report.sections.length + 1}`,
    72,
    height - 32,
  );
}

export default function AnalyticsExports({
  report,
}: {
  report: AnalyticsReport;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function downloadCsv() {
    const rows = [
      ["Section", "Metric", "Value"],
      ...report.metrics.map((metric) => ["Overview", metric.label, metric.value]),
      ...report.sections.flatMap((section) =>
        section.items.map((item) => [section.title, item.label, item.value]),
      ),
    ];
    const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    downloadBlob(new Blob([content], { type: "text/csv;charset=utf-8" }), "e-service-analytics.csv");
  }

  async function downloadWord() {
    setBusy(true);
    setMessage("");
    try {
      const children = [
        new Paragraph({ text: "E-SERVICE HUB Analytics Report", heading: HeadingLevel.TITLE }),
        new Paragraph({ text: `Generated ${report.generatedAt}` }),
        new Paragraph({ text: "Key indicators", heading: HeadingLevel.HEADING_1 }),
        ...report.metrics.map((metric) => new Paragraph({ text: `${metric.label}: ${metric.value}` })),
        ...report.sections.flatMap((section) => [
          new Paragraph({ text: section.title, heading: HeadingLevel.HEADING_1 }),
          ...section.items.map((item) => new Paragraph({ text: `${item.label}: ${item.value}` })),
        ]),
      ];
      const documentFile = new Document({ sections: [{ children }] });
      downloadBlob(await Packer.toBlob(documentFile), "e-service-analytics.docx");
    } catch (error) {
      console.error("Could not create the Word report", error);
      setMessage("The Word report could not be generated. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadSlides() {
    setBusy(true);
    setMessage("");
    try {
      const presentation = new pptxgen();
      presentation.layout = "LAYOUT_WIDE";
      presentation.author = "E-SERVICE HUB";
      presentation.subject = "Analytics and performance report";
      presentation.title = "E-SERVICE HUB Analytics";
      presentation.company = "E-SERVICE HUB";

      const titleSlide = presentation.addSlide();
      titleSlide.background = { color: "F4F7FB" };
      titleSlide.addText("E-SERVICE HUB", {
        x: 0.7, y: 1.65, w: 12, h: 0.7, fontSize: 32, bold: true, color: "082654",
      });
      titleSlide.addText("Analytics and reports", {
        x: 0.7, y: 2.45, w: 12, h: 0.5, fontSize: 22, color: "52627A",
      });
      titleSlide.addText(`Generated ${report.generatedAt}`, {
        x: 0.7, y: 6.65, w: 12, h: 0.3, fontSize: 12, color: "63738A",
      });

      const metricsSlide = presentation.addSlide();
      metricsSlide.addText("Key indicators", {
        x: 0.55, y: 0.35, w: 12, h: 0.5, fontSize: 24, bold: true, color: "082654",
      });
      report.metrics.forEach((metric, index) => {
        const column = index % 2;
        const row = Math.floor(index / 2);
        metricsSlide.addText(metric.label, {
          x: 0.7 + column * 6.1, y: 1.25 + row * 1.2, w: 5.4, h: 0.35,
          fontSize: 14, color: "63738A",
        });
        metricsSlide.addText(metric.value, {
          x: 0.7 + column * 6.1, y: 1.62 + row * 1.2, w: 5.4, h: 0.5,
          fontSize: 24, bold: true, color: "082654",
        });
      });

      report.sections.forEach((section) => {
        const slide = presentation.addSlide();
        slide.addText(section.title, {
          x: 0.55, y: 0.35, w: 12, h: 0.5, fontSize: 24, bold: true, color: "082654",
        });
        const items = section.items.slice(0, 10);
        const maximum = Math.max(1, ...items.map((item) => chartValue(item.value)));
        items.forEach((item, index) => {
          const y = 1.15 + index * 0.53;
          const numericValue = chartValue(item.value);
          slide.addText(item.label, {
            x: 0.7, y, w: 3.2, h: 0.3, fontSize: 13, color: "52627A",
          });
          slide.addShape(presentation.ShapeType.rect, {
            x: 4.0, y: y + 0.04, w: 6.8, h: 0.18,
            line: { color: "DCE5F1", transparency: 100 },
            fill: { color: "DCE5F1" },
          });
          slide.addShape(presentation.ShapeType.rect, {
            x: 4.0, y: y + 0.04, w: Math.max(0.04, (6.8 * numericValue) / maximum), h: 0.18,
            line: { color: "1C75BC", transparency: 100 },
            fill: { color: "1C75BC" },
          });
          slide.addText(item.value, {
            x: 11.0, y, w: 1.4, h: 0.3, fontSize: 13, color: "082654", align: "right",
          });
        });
      });

      await presentation.writeFile({ fileName: "e-service-analytics.pptx" });
    } catch (error) {
      console.error("Could not create the PowerPoint report", error);
      setMessage("The slide deck could not be generated. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadVideo() {
    setBusy(true);
    setMessage("");
    try {
      if (typeof MediaRecorder === "undefined") {
        throw new Error("Video recording is not supported by this browser.");
      }

      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const context = canvas.getContext("2d");
      if (!context || typeof canvas.captureStream !== "function") {
        throw new Error("Canvas video recording is not supported by this browser.");
      }

      const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("This browser cannot encode a WebM video.");

      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };

      try {
        await new Promise<void>((resolve, reject) => {
          recorder.onerror = () => reject(new Error("Video recording failed."));
          recorder.onstop = () => {
            downloadBlob(new Blob(chunks, { type: mimeType }), "e-service-analytics.webm");
            resolve();
          };
          recorder.start();
          const slideDuration = 1800;
          const slideCount = report.sections.length + 1;
          const startedAt = performance.now();
          const renderNextFrame = (now: number) => {
            const elapsed = now - startedAt;
            const frame = Math.min(slideCount - 1, Math.floor(elapsed / slideDuration));
            const slideElapsed = elapsed - frame * slideDuration;
            const progress = Math.min(1, slideElapsed / (slideDuration / 2));
            drawVideoFrame(context, report, frame, frame, progress);
            if (elapsed >= slideCount * slideDuration) {
              recorder.stop();
              return;
            }
            window.requestAnimationFrame(renderNextFrame);
          };
          window.requestAnimationFrame(renderNextFrame);
        });
      } finally {
        stream.getTracks().forEach((track) => track.stop());
      }
    } catch (error) {
      console.error("Could not create the video report", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "The video report could not be generated. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="analytics-export">
      <button type="button" onClick={() => window.print()} disabled={busy}>
        Print / Save PDF
      </button>
      <button type="button" onClick={downloadWord} disabled={busy}>
        Download Word
      </button>
      <button type="button" onClick={downloadCsv} disabled={busy}>
        Download CSV
      </button>
      <button type="button" onClick={downloadSlides} disabled={busy}>
        Download slides
      </button>
      <button type="button" onClick={downloadVideo} disabled={busy}>
        Export video
      </button>
      {busy && <span role="status">Preparing report...</span>}
      {message && <span className="analytics-export-message" role="alert">{message}</span>}
    </div>
  );
}
