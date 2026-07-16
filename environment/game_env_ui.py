import numpy as np
import gymnasium as gym
from gymnasium import spaces
from playwright.sync_api import sync_playwright, Page


class PicoParkEnvUI(gym.Env):
    metadata = {"render_modes": ["human"], "render_fps": 30}

    def __init__(
        self,
        url: str = "http://localhost:8080",
        view_radius: int = 2,
        render_mode: str = "human",
        headless: bool = False,
        level: int = 1
    ):
        super().__init__()
        self.url = url
        self.view_radius = view_radius
        self.render_mode = render_mode
        self.level = level

        # --- Launch browser ---
        self._pw = sync_playwright().start()
        self._browser = self._pw.chromium.launch(headless=headless)
        self._page = self._browser.new_page()

        # Load game page (no ?play=1 → AI mode, UI renders but doesn't drive engine)
        self._page.goto(f"{url}/index.html?lvl={str(level)}")

        self._page.wait_for_function("() => typeof window.game !== 'undefined'")

        self._page.evaluate(
            "(r) => { window.game.engine.cfg.viewRadius = r; }",
            view_radius,
        )

        # --- Read meta and define spaces ---
        meta = self._get_meta()
        obs_h, obs_w = meta["observation_shape"]

        self.observation_space = spaces.Box(
            low=meta["tile_min"],
            high=meta["tile_max"],
            shape=(obs_h, obs_w),
            dtype=np.int32,
        )
        self.action_space = spaces.Discrete(meta["action_count"])

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _get_meta(self) -> dict:
        """Mirror of bridge.mjs 'meta' command, but pulled from window.game."""
        return self._page.evaluate("""() => {
            const { engine, ACTION_COUNT, TILE } = window.game;
            const obs = engine.getObservation();
            return {
                observation_shape: [obs.length, obs[0].length],
                action_count: ACTION_COUNT,
                tile_min: TILE.EMPTY,
                tile_max: TILE.GOAL,
            };
        }""")

    # ------------------------------------------------------------------
    # Gym API
    # ------------------------------------------------------------------

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        obs = self._page.evaluate("() => window.game.engine.reset()")
        return np.array(obs, dtype=np.int32), {}

    def step(self, action: int):
        result = self._page.evaluate(
            # Pass action as an argument to avoid JS injection risk
            "(a) => window.game.engine.step(a)",
            int(action),
        )
        obs = np.array(result["observation"], dtype=np.int32)
        reward = float(result["reward"])
        terminated = bool(result["terminated"])
        truncated = bool(result["truncated"])
        info = result.get("info", {})
        return obs, reward, terminated, truncated, info

    def render(self):
        pass

    def close(self):
        if self._browser:
            self._browser.close()
            self._browser = None
        if self._pw:
            self._pw.stop()
            self._pw = None

if __name__ == "__main__":
    import time

    print("Launching browser env...")
    env = PicoParkEnvUI(headless=False)

    print(f"  observation_space : {env.observation_space}")
    print(f"  action_space      : {env.action_space}")

    N_EPISODES = 1
    MAX_STEPS = 200

    # a time for alt-tab to new browser!!!
    time.sleep(2)

    try:
        for ep in range(N_EPISODES):
            obs, info = env.reset()
            assert obs.shape == env.observation_space.shape, (
                f"reset obs shape {obs.shape} != {env.observation_space.shape}"
            )

            total_reward = 0.0
            steps = 0

            for t in range(MAX_STEPS):
                # Sample a random valid action
                action = env.action_space.sample()
                obs, reward, terminated, truncated, info = env.step(action)

                # --- sanity checks on every step ---
                assert obs.shape == env.observation_space.shape, (
                    f"step obs shape {obs.shape} mismatch"
                )
                assert env.observation_space.contains(obs), (
                    "observation out of declared bounds"
                )

                total_reward += reward
                steps += 1

                # Small delay so the movement is watchable
                time.sleep(0.03)

                if terminated or truncated:
                    break

            end = "terminated" if terminated else ("truncated" if truncated else "max_steps")
            print(
                f"Episode {ep + 1}/{N_EPISODES}: "
                f"steps={steps}, reward={total_reward:.2f}, end={end}"
            )

        print("\n All checks passed — the env is healthy.")

    except AssertionError as e:
        print(f"\n Sanity check FAILED: {e}")
    except Exception as e:
        print(f"\n Error during smoke test: {e}")
    finally:
        env.close()
        print("Browser closed.")
