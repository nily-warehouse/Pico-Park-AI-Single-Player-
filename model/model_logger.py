import pickle
from pathlib import Path

import neat

class GenomeCheckpointer(neat.reporting.BaseReporter):

    def __init__(self, save_dir, top_n=None):
        self.save_dir = Path(save_dir)
        self.save_dir.mkdir(parents=True, exist_ok=True)
        self.top_n = top_n
        self._generation = 0

    def start_generation(self, generation):
        self._generation = generation

    def post_evaluate(self, config, population, species_set, best_genome):

        sorted_genomes = sorted(
            population.values(),
            key=lambda g: g.fitness if g.fitness is not None else -float("inf"),
            reverse=True,
        )

        to_save = sorted_genomes if self.top_n is None else sorted_genomes[: self.top_n]

        gen_dir = self.save_dir / f"gen_{self._generation:04d}"
        gen_dir.mkdir(exist_ok=True)

        for rank, genome in enumerate(to_save, start=1):
            fitness_str = f"{genome.fitness:.4f}" if genome.fitness is not None else "none"
            path = gen_dir / f"rank{rank:03d}_fit{fitness_str}.pkl"
            with open(path, "wb") as f:
                pickle.dump(genome, f)

        print(
            f"[GenomeCheckpointer] gen={self._generation:04d} | "
            f"saved {len(to_save)} genomes → {gen_dir}"
        )
