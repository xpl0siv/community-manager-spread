import type { N } from "../../../domain/plan.js";
import type { SceneLayout } from "../context.js";

/** Escena «crowd». */
export const sceneCrowd: SceneLayout = (x) => {
  const { mood, W, H, wide, S, c, K } = x;
  {
 {
        const size = S * 0.23,
          rows = wide
            ? [
                { y: H * 0.32, n: 5 },
                { y: H * 0.7, n: 4 }
              ]
            : [
                { y: H * 0.3, n: 4 },
                { y: H * 0.6, n: 3 }
              ];
        let k = 0;
        const nodes: N[] = [];
        for (const row of rows) {
          const gap = W / (row.n + 1);
          for (let m = 0; m < row.n; m++, k++) {
            const b = c.bare(gap * (m + 1), row.y, size, K ?? "user", k % 3 === 1 ? "cb" : k % 3 === 2 ? "cw" : "");
            c.from(
              b,
              { scale: 0, opacity: 0, y: 30 },
              { scale: 1, opacity: 1, y: 0, duration: c.du(0.5), ease: mood.pop },
              0.08 + k * 0.11
            );
            nodes.push(b);
          }
        }
        for (let j = 0; j < k; j += 2) c.idle(nodes[j]!, 1.2 + j * 0.05, 9, 0.9);
        return;
      }
  }
};
