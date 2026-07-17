import json
import subprocess

import numpy as np
import gymnasium as gym
from gymnasium import spaces

import time

class PicoParkEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, bridge_path="bridge.mjs", node_bin="node", view_radius=2, level=1):
        super().__init__()
        if isinstance(view_radius, bool) or not isinstance(
            view_radius, (int, np.integer)
        ):
            raise TypeError("view_radius must be a non-negative integer")
        if view_radius < 0:
            raise ValueError("view_radius must be a non-negative integer")
        if level not in [1, 2, 3, 4]:
            raise ValueError("possibe levels: 1, 2, 3, 4")

        self.view_radius = int(view_radius)
        self.level = level
        # Launch the Node bridge as a long-lived subprocess.
        self.proc = subprocess.Popen(
            [node_bin, bridge_path, str(self.view_radius), str(level)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            bufsize=1,  # line-buffered
        )
        # Ask the engine for its spaces so Python never hardcodes shapes.
        meta = self._rpc({"cmd": "meta"})
        self.action_space = spaces.Discrete(meta["action_count"])
        self.observation_space = spaces.Box(
            low=meta["tile_min"],
            high=meta["tile_max"],
            shape=tuple(meta["observation_shape"]),
            dtype=np.float32,
        )

    def _rpc(self, msg):
        """Send one command and read exactly one JSON response line."""
        if self.proc.poll() is not None:
            raise RuntimeError("Node bridge process has exited")
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError("Node bridge closed the pipe")
        res = json.loads(line)
        if "error" in res:
            raise RuntimeError(f"bridge error: {res['error']}")
        return res

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        res = self._rpc({"cmd": "reset"})
        obs = np.asarray(res["observation"], dtype=np.float32)
        return obs, {}

    def step(self, action):
        res = self._rpc({"cmd": "step", "action": int(action)})
        obs = np.asarray(res["observation"], dtype=np.float32)
        return (
            obs,
            float(res["reward"]),
            bool(res["terminated"]),
            bool(res["truncated"]),
            res.get("info", {}),
        )

    def close(self):
        if self.proc and self.proc.poll() is None:
            try:
                self.proc.stdin.close()
            except Exception:
                pass
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.proc.kill()


# --- mocking test ---

def mock_print(obs):
    for i in obs:
        for j in i:
            if j == 0:
                print(' ', end=' ')
            elif j == 1:
                print('#', end=' ')
            elif j == 3:
                print('@', end=' ')
            else:
                print('X', end=' ')
        print()

if __name__ == "__main__":

    # define env
    env = PicoParkEnv()
    obs, _ = env.reset()
    
    total = 0.0

    while True:
        a = env.action_space.sample()
        obs, r, terminated, truncated, info = env.step(a)
        total += r

        mock_print(obs)
        print('Action = ', a)
        print('- - - - - - - - - -')
        time.sleep(0.5)

        if terminated or truncated:
            print("Episode end:", info, "return:", round(total, 3))
            obs, _ = env.reset()
            break

    env.close()
