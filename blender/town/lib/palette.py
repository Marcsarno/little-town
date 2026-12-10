"""House palette: warm, saturated toy colours (sRGB hex). AO tints toward plum, never black."""

PALETTE = {
    'cream': '#FFF4E0', 'white': '#FFFDF8', 'ivory': '#F7EBD6',
    'wood': '#C98B5A', 'wood_light': '#E2AE7C', 'wood_dark': '#9A6642', 'wood_pale': '#EDC9A0',
    'red': '#D9474B', 'red_dark': '#A8323A', 'cranberry': '#B23A48',
    'green': '#3F8A5A', 'green_light': '#7DBB6A', 'pine': '#2E7A4C', 'pine_light': '#4E9E5E',
    'gold': '#F2C14E', 'gold_dark': '#D69A2E', 'butter': '#F6D58E',
    'pink': '#F49AB8', 'pink_light': '#FBD0DC', 'pink_hot': '#EE6A9A', 'rose': '#E77F8F',
    'lilac': '#B9A2E0', 'purple': '#8E6CC8', 'lavender': '#D8C8F0',
    'teal': '#5FB8B0', 'mint': '#BFE6CF', 'sky': '#8FC8EE', 'blue': '#4F8FD8', 'navy': '#3D4F8A',
    'orange': '#EE8E3C', 'coral': '#F07A63', 'peach': '#F8C39A', 'brown': '#8C5A3C', 'tan': '#D9A066',
    'grey': '#B8B2AE', 'grey_dark': '#7C7573', 'steel': '#CDC6C6', 'ink': '#3B2630', 'charcoal': '#55464C',
    'glass': '#CFE9F7', 'screen': '#6FA8E8', 'flame': '#FFB347',
    'grass': '#86C25A', 'grass_dark': '#6EAE48', 'concrete': '#C9C2B8', 'stone': '#D8CBB8',
    'leaf': '#5DA84E', 'trunk': '#A87A4E', 'banana': '#F7D85C', 'apple': '#E0484E',
    # walls (room side) and floors
    'w_bed': '#F8CDD6', 'w_living': '#F8E1B0', 'w_kitchen': '#CDEAD5', 'w_bath': '#C2E5EE',
    'w_hall': '#F7D0B2', 'w_play': '#D5E3F8', 'w_garage': '#E2DCD2', 'w_out': '#F3E3CB', 'w_cap': '#E6C9A6',
    'f_bed': '#D9C6EC', 'f_bed2': '#CDB8E4', 'f_wood': '#DDA670', 'f_wood2': '#CB9060', 'f_wood3': '#E8B987',
    'f_tile_a': '#FFF6E6', 'f_tile_b': '#A8D8CB', 'f_bath_a': '#FFFFFF', 'f_bath_b': '#BFE0F0',
    # town
    'road': '#A9A4A8', 'road_dark': '#9B969B', 'line': '#FFF6DC', 'kerb': '#F6E9D0', 'walk': '#E9DCC8', 'walk2': '#E0D1BB',
    'lawn': '#8CC65C', 'lawn2': '#7BB850', 'drive': '#D9CDBD', 'roof_red': '#E0705E', 'roof_blue': '#6F9ED8',
    'roof_green': '#5FA77A', 'roof_plum': '#A77BB8', 'roof_brown': '#B9825A', 'brick': '#D2654F', 'brick2': '#C45A47',
    'water': '#7CC8E8', 'water2': '#A6DDF2', 'court': '#5F9BD6', 'court2': '#6FB27A', 'sand': '#F1D9A6',
    'hill': '#9ACB6A', 'hill2': '#B4D97E', 'h_lav': '#D9C8F2', 'h_mint': '#C6EBD3', 'h_peach': '#FAD3B5', 'h_sky': '#C7E1F6',
    'h_butter': '#F9E6A6', 'h_pink': '#F9CFDA', 'f_hall': '#C68A5C', 'f_hall2': '#B57B50', 'f_garage': '#BFB8AE', 'f_garage2': '#B3ACA2',
}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lin(key_or_hex):
    """Linear RGB tuple for a palette key or a '#RRGGBB' string."""
    h = PALETTE.get(key_or_hex, key_or_hex).lstrip('#')
    return tuple(srgb_to_lin(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def mix(a, b, t):
    a, b = lin(a) if isinstance(a, str) else a, lin(b) if isinstance(b, str) else b
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def scale(c, k):
    c = lin(c) if isinstance(c, str) else c
    return tuple(x * k for x in c)


SHADOW_MULT = (0.58, 0.44, 0.56)
