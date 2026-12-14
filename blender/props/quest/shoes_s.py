import shoes as S


def build(L):
    L.add('shoe_stinky', S.stinky(), note='the pooped-in shoe; small comic brown swirl in the opening')
    L.add('shoe_box', S.box())
    L.add('shoes_clown', S.pair(S.clown_shoe, gap=0.2, toe_out=8))
    L.add('shoes_flippers', S.pair(S.flipper, gap=0.15, toe_out=10))
    L.add('shoes_skates', S.pair(S.skate, gap=0.17, toe_out=6))
    L.add('shoes_new', S.pair(S.new_shoe, gap=0.15, toe_out=6))
