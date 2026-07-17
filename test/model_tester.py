CONFIG_TEMPLATE = """
[NEAT]
fitness_criterion     = max
fitness_threshold     = {fitness_threshold}
no_fitness_termination = False
pop_size              = 150
reset_on_extinction   = True

[DefaultGenome]
# node activation
activation_default      = tanh
activation_mutate_rate  = 0.05
activation_options      = tanh relu sigmoid

# node aggregation
aggregation_default     = sum
aggregation_mutate_rate = 0.0
aggregation_options     = sum

# node bias
bias_init_mean          = 0.0
bias_init_stdev         = 1.0
bias_max_value          = 30.0
bias_min_value          = -30.0
bias_mutate_power       = 0.5
bias_mutate_rate        = 0.7
bias_replace_rate       = 0.1

# genome compatibility
compatibility_disjoint_coefficient = 1.0
compatibility_weight_coefficient   = 0.5

# connection add/remove rates
conn_add_prob           = 0.5
conn_delete_prob        = 0.5

# connection enable options
enabled_default         = True
enabled_mutate_rate     = 0.01

feed_forward            = True
initial_connection      = full_direct

# node add/remove rates
node_add_prob           = 0.2
node_delete_prob        = 0.2

# network parameters
num_hidden              = 0
num_inputs              = {num_inputs}
num_outputs             = {num_outputs}

# node response
response_init_mean      = 1.0
response_init_stdev     = 0.0
response_max_value      = 30.0
response_min_value      = -30.0
response_mutate_power   = 0.0
response_mutate_rate    = 0.0
response_replace_rate   = 0.0

# connection weight
weight_init_mean        = 0.0
weight_init_stdev       = 1.0
weight_max_value        = 30
weight_min_value        = -30
weight_mutate_power     = 0.5
weight_mutate_rate      = 0.8
weight_replace_rate     = 0.1

[DefaultSpeciesSet]
compatibility_threshold = 3.0

[DefaultStagnation]
species_fitness_func = max
max_stagnation       = 20
species_elitism      = 2

[DefaultReproduction]
elitism            = 2
survival_threshold = 0.2
"""

import pickle, time, sys
from pathlib import Path

import numpy as np
import neat

project_root = Path.cwd().parent
sys.path.append(str(project_root))
from environment.game_env_ui import PicoParkEnvUI

def build_config(num_inputs, num_outputs, fitness_threshold=1e9, path="neat_config.txt"):

    text = CONFIG_TEMPLATE.format(
        num_inputs=num_inputs,
        num_outputs=num_outputs,
        fitness_threshold=fitness_threshold,
    )
    with open(path, "w") as f:
        f.write(text)
    return path

def make_normalizer(env):

    low = np.asarray(env.observation_space.low, dtype=np.float32).flatten()
    high = np.asarray(env.observation_space.high, dtype=np.float32).flatten()
    span = np.where((high - low) > 0, high - low, 1.0)

    def norm(obs_flat):
        return 2.0 * (obs_flat - low) / span - 1.0

    return norm

def play(episodes:int, view_radius:int, level:int, model_dir:str):

    env = PicoParkEnvUI(view_radius=view_radius, level=level)
    num_inputs = int(np.prod(env.observation_space.shape))
    num_outputs = int(env.action_space.n)
    normalizer = make_normalizer(env)

    config_path = build_config(num_inputs, num_outputs)
    config = neat.Config(
        neat.DefaultGenome,
        neat.DefaultReproduction,
        neat.DefaultSpeciesSet,
        neat.DefaultStagnation,
        config_path,
    )

    with open(model_dir, "rb") as f:
        winner = pickle.load(f)
    net = neat.nn.FeedForwardNetwork.create(winner, config)

    try:
        for ep in range(episodes):
            obs, _ = env.reset()
            total, done = 0.0, False

            # alt-tab waiting!
            time.sleep(2)

            while not done:
                time.sleep(0.03)
                inputs = normalizer(obs.flatten().astype(np.float32))
                action = int(np.argmax(net.activate(inputs)))
                obs, reward, terminated, truncated, _ = env.step(action)
                total += reward
                done = terminated or truncated
            print(f"Episode {ep + 1}: reward = {total:.2f}")
    finally:
        env.close()


if __name__ == "__main__":
    model_dir = input('Enter model path (pkl): ') # '../model/winner.pkl'
    level = str(input('Enter model level: ')) # 1
    play(episodes=1, view_radius=10, level=level, model_dir=model_dir)