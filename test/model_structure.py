import pickle, sys

def load_genome(path):
    with open(path, "rb") as f:
        return pickle.load(f)

def infer_io_keys(genome):

    # inputs only appear as sources inside connections
    input_keys = set()
    for (src, dst) in genome.connections:
        if src < 0:
            input_keys.add(src)

    # outputs = the contiguous block of non-negative keys starting at 0.
    # everything else in genome.nodes that isn't an output is hidden.
    node_keys = sorted(k for k in genome.nodes if k >= 0)
    output_keys = []
    expected = 0
    for k in node_keys:
        if k == expected:
            output_keys.append(k)
            expected += 1
        else:
            break

    input_keys = sorted(input_keys)
    hidden_keys = [k for k in genome.nodes if k not in output_keys]
    return input_keys, output_keys, sorted(hidden_keys)


def build_layers(input_keys, output_keys, connections):

    connections = [c for c in connections]  # list of (src, dst)
    required = set(output_keys)

    # find all nodes that eventually feed into an output (prune dead branches)
    s = set(output_keys)
    while True:
        t = set(a for (a, b) in connections if b in s and a not in s)
        if not t:
            break
        layer_nodes = set(x for x in t if x not in input_keys)
        if not layer_nodes:
            break
        required |= layer_nodes
        s = s | t

    layers = []
    known = set(input_keys)
    while True:
        # candidate nodes: all direct successors of already-known nodes
        candidates = set(b for (a, b) in connections if a in known and b not in known)
        # keep a candidate only if ALL its inputs are already known
        this_layer = set()
        for n in candidates:
            if n in required and all(a in known for (a, b) in connections if b == n):
                this_layer.add(n)
        if not this_layer:
            break
        layers.append(this_layer)
        known |= this_layer
    return layers


def describe_genome(path):

    genome = load_genome(path)

    input_keys, output_keys, hidden_keys = infer_io_keys(genome)

    enabled = [cg.key for cg in genome.connections.values() if cg.enabled]
    layers = build_layers(input_keys, output_keys, enabled)

    print(f"Inputs : {len(input_keys)}  keys={input_keys}")
    print(f"Outputs: {len(output_keys)} keys={output_keys}")
    print(f"Hidden : {len(hidden_keys)} keys={hidden_keys}")
    print(f"Connections: {len(enabled)} enabled / {len(genome.connections)} total")
    print(f"Feed-forward layers: {len(layers)}")
    for i, layer in enumerate(layers):
        print(f"  layer {i}: {sorted(layer)}")

    print("\nNodes:")
    for nid in sorted(genome.nodes):
        ng = genome.nodes[nid]
        role = "output" if nid in output_keys else "hidden"
        # attributes may vary by NEAT version; guard with getattr
        act = getattr(ng, "activation", "?")
        agg = getattr(ng, "aggregation", "?")
        bias = getattr(ng, "bias", 0.0)
        print(f"  node {nid:>3} ({role}): act={act}, agg={agg}, bias={bias:.3f}")

    print("\nConnections (src -> dst : weight):")
    for (src, dst), cg in genome.connections.items():
        flag = "" if cg.enabled else "  [disabled]"
        print(f"  {src:>3} -> {dst:>3} : {cg.weight:+.3f}{flag}")

    return {
        "num_inputs": len(input_keys),
        "num_outputs": len(output_keys),
        "hidden": hidden_keys,
        "layers": [sorted(l) for l in layers],
        "connections": enabled,
    }

if __name__ == "__main__":
    describe_genome(sys.argv[1])