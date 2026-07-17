import { GameEngine, ACTION_COUNT, TILE } from "../src/gameEngine.js";
import { level1, level2, level3, level4 } from "../src/levels.js";

const viewRadius = process.argv[2] === undefined ? 2 : Number(process.argv[2]);
const levelNumber = process.argv[3] === undefined ? 1 : Number(process.argv[3]);

let engine = NaN
if (levelNumber == 4) {
  engine = new GameEngine(level4, { viewRadius });
} else if (levelNumber == 3) {
  engine = new GameEngine(level3, { viewRadius });
} else if (levelNumber == 2) {
  engine = new GameEngine(level2, { viewRadius });
} else {
  engine = new GameEngine(level1, { viewRadius });
}

const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

process.stdin.setEncoding("utf8");
let buffer = "";

process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let idx;
  // Process every complete line currently in the buffer.
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;

    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ error: "bad json" });
      continue;
    }
    handle(msg);
  }
});

function handle(msg) {
  switch (msg.cmd) {
    case "meta":
      {
        const observation = engine.getObservation();
        send({
          observation_shape: [observation.length, observation[0].length],
          action_count: ACTION_COUNT,
          tile_min: TILE.EMPTY,
          tile_max: TILE.GOAL,
        });
      }
      break;
    case "reset":
      send({ observation: engine.reset() });
      break;
    case "step":
      send(engine.step(msg.action));
      break;
    default:
      send({ error: "unknown cmd" });
  }
}
