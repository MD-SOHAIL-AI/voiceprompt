import type { CanvasScene } from "../types";
import { block, disc } from "../draw";

const width = 790,
  height = 520;
const scene: CanvasScene = {
  kind: "canvas",
  drop: [137, 25, 0.55],
  fit: "centre",
  focus: { x: 747, y: 330, zoom: 0.5 },
  backdrop(c, w, h) {
    c.fillStyle = "#ff8f7d";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffa08f";
    for (let x = -h; x < w + h; x += 90) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 34, 0);
      c.lineTo(x + 34 - h * 0.6, h);
      c.lineTo(x - h * 0.6, h);
      c.fill();
    }
  },
  draw(c, { levels, time, pill }) {
    if (pill) {
      c.translate(92, 1);
      c.scale(0.115, 0.085);
    } else c.translate(352, 84);
    if (!pill) {
      c.save();
      c.shadowColor = "rgba(120,30,30,.45)";
      c.shadowBlur = 50;
      c.shadowOffsetY = 26;
      block(c, 0, 0, width, height, 30, "#17a398");
      c.restore();
    }
    const shell = c.createLinearGradient(0, 0, 0, height);
    shell.addColorStop(0, "#25bfb2");
    shell.addColorStop(1, "#0f8b82");
    block(c, 0, 0, width, height, 30, "#17a398");
    block(c, 5, 5, width - 10, height - 10, 26, shell);
    block(c, 46, 38, width - 92, 330, 16, "#fffaf0");
    block(c, 46, 300, width - 92, 22, 0, "#ffcf4a");
    block(c, 46, 322, width - 92, 22, 0, "#ef5b5b");
    block(c, 46, 344, width - 92, 24, [0, 0, 16, 16], "#6a4fb3");
    if (!pill) {
      c.strokeStyle = "#cfe0ea";
      c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(76, 96 + i * 46);
        c.lineTo(width - 76, 96 + i * 46);
        c.stroke();
      }
    }
    block(c, 196, 262, 398, 128, 64, "#143634");
    block(c, 300, 276, 190, 100, 8, "#0b2422");
    const reel = (x: number, tape: number, turn: number) => {
      c.save();
      c.beginPath();
      c.roundRect(300, 276, 190, 100, 8);
      c.clip();
      disc(c, x, 326, tape, "#3d2418");
      c.restore();
      disc(c, x, 326, 44, "#f6f3ea");
      disc(c, x, 326, 31, "#143634");
      c.fillStyle = "#f6f3ea";
      for (let i = 0; i < 6; i++) {
        c.save();
        c.translate(x, 326);
        c.rotate(turn + (i * Math.PI) / 3);
        c.fillRect(-5, -33, 10, 14);
        c.restore();
      }
    };
    reel(262, 122, time);
    reel(528, 78, time * 1.4);
    for (let i = 0; i < 13; i++) {
      const tall = Math.max(3, levels[i * 2 + 3] * 86);
      block(c, 306 + i * 14, 370 - tall, 8, tall, 2, "#ffcf4a");
    }
    c.beginPath();
    c.moveTo(170, height - 5);
    c.lineTo(206, 420);
    c.lineTo(584, 420);
    c.lineTo(620, height - 5);
    c.closePath();
    c.fillStyle = "#0c7a72";
    c.fill();
    disc(c, 250, 474, 17, "#0a3b38");
    disc(c, 540, 474, 17, "#0a3b38");
    disc(c, 330, 486, 11, "#0a3b38");
    disc(c, 460, 486, 11, "#0a3b38");
    for (const x of [26, width - 26])
      for (const y of [26, height - 26]) {
        disc(c, x, y, 9, "#dcefe9");
        c.fillStyle = "#0f8b82";
        c.fillRect(x - 6, y - 1.5, 12, 3);
      }
  },
};
export default scene;
