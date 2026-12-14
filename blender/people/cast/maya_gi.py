"""Maya in her jiu-jitsu gi (id `maya_gi`, 1.18 m): the same Maya as `classmate_maya` (same head,
hair and skin), barefoot in a white kids' gi. The belt is its own material named `belt` (white in
the file) so the dojo can recolour it for the belt ranks.
Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0."""
import kidbody as KB
from classmate_maya import MayaHead


class MayaGi(MayaHead, KB.Kid):
    NAME = "maya_gi"
    TITLE = "Maya in her gi (maya_gi)"
    HEIGHT = 1.18
    OUTFIT = "gi"
    COLORS = dict(MayaHead.COLORS_HEAD)


def make():
    return MayaGi()
