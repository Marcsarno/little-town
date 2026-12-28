"""Animation curves on Blender 4.2 and on 5.x alike.

Blender 5 took `Action.fcurves` away: curves live in a slot's channel bag. `curves(act, owner)` gives something with
`.new(path, index, action_group)` that also iterates; `strip(track, name, act)` puts the action on a track, with its slot.
"""


def _bag(act, owner):
    from bpy_extras import anim_utils
    slot = act.slots[0] if len(act.slots) else act.slots.new(owner.id_type, owner.name)
    return anim_utils.action_ensure_channelbag_for_slot(act, slot)


class _Curves:
    def __init__(self, bag):
        self.bag = bag

    def new(self, path, index=0, action_group=""):
        return self.bag.fcurves.new(path, index=index, group_name=action_group)

    def __iter__(self):
        return iter(self.bag.fcurves)


def curves(act, owner):
    return act.fcurves if hasattr(act, "fcurves") else _Curves(_bag(act, owner))


def strip(track, name, act):
    s = track.strips.new(name, 0, act)
    if getattr(act, "slots", None) and hasattr(s, "action_slot") and s.action_slot is None:
        s.action_slot = act.slots[0]
    return s
