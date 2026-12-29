"""The game's sound effects, one module per family. Each module's build() returns {cue: [takes]}.

A take is a stereo float32 array at studio.foley.RATE made only from recordings (see studio/foley.py).
tools/bake-sfx.py sets the loudness of every take and writes the bank.
"""
