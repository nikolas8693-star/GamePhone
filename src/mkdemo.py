#!/usr/bin/env python3
"""Mini assembler per creare una ROM demo Game Boy (homebrew originale)."""
import sys

code = bytearray(0x8000)
for i in range(len(code)):
    code[i] = 0xFF
pc = 0
labels = {}
fix = []  # (pos, label, kind)

def org(a):
    global pc
    pc = a
def emit(*bs):
    global pc
    for b in bs:
        code[pc] = b & 0xFF
        pc += 1
def label(n):
    labels[n] = pc
def w16(v):
    emit(v & 0xFF, v >> 8)
def ref16(op, lab):
    emit(op); fix.append((pc, lab, 'abs')); emit(0, 0)
def jr(op, lab):
    emit(op); fix.append((pc, lab, 'rel')); emit(0)

# --- glifi 8x8 (1 = pixel acceso) ---
G = {
 ' ': ["........"]*8,
 'A': ["..###...",".##.##..","##...##.","##...##.","#######.","##...##.","##...##.","........"],
 'B': ["######..","##...##.","##...##.","######..","##...##.","##...##.","######..","........"],
 'C': [".#####..","##...##.","##......","##......","##......","##...##.",".#####..","........"],
 'D': ["#####...","##..##..","##...##.","##...##.","##...##.","##..##..","#####...","........"],
 'E': ["#######.","##......","##......","######..","##......","##......","#######.","........"],
 'F': ["#######.","##......","##......","######..","##......","##......","##......","........"],
 'G': [".#####..","##...##.","##......","##.####.","##...##.","##...##.",".######.","........"],
 'I': ["######..","..##....","..##....","..##....","..##....","..##....","######..","........"],
 'L': ["##......","##......","##......","##......","##......","##......","#######.","........"],
 'M': ["##...##.","###.###.","#######.","##.#.##.","##...##.","##...##.","##...##.","........"],
 'N': ["##...##.","###..##.","####.##.","##.####.","##..###.","##...##.","##...##.","........"],
 'O': [".#####..","##...##.","##...##.","##...##.","##...##.","##...##.",".#####..","........"],
 'P': ["######..","##...##.","##...##.","######..","##......","##......","##......","........"],
 'H': ["##...##.","##...##.","##...##.","#######.","##...##.","##...##.","##...##.","........"],
 'R': ["######..","##...##.","##...##.","######..","##.##...","##..##..","##...##.","........"],
 'S': [".#####..","##...##.","##......",".#####..","......##","##...##.",".#####..","........"],
 'U': ["##...##.","##...##.","##...##.","##...##.","##...##.","##...##.",".#####..","........"],
 'V': ["##...##.","##...##.","##...##.","##...##.",".##.##..","..###...","...#....","........"],
 '=': ["........","........","######..","........","######..","........","........","........"],
}
order = list(G.keys())
tiles = bytearray()
for ch in order:
    for row in G[ch]:
        b = 0
        for i, c in enumerate(row):
            if c == '#': b |= 0x80 >> i
        tiles += bytes([b, b])
# sprite: palla (bordo colore 3, interno colore 1, riflesso colore 2)
ball = ["..####..",".#oooo#.","#o**ooo#","#o*oooo#","#oooooo#","#oooooo#",".#oooo#.","..####.."]
for row in ball:
    lo = hi = 0
    for i, c in enumerate(row):
        bit = 0x80 >> i
        if c == '#': lo |= bit; hi |= bit
        elif c == 'o': lo |= bit
        elif c == '*': hi |= bit
    tiles += bytes([lo, hi])
BALL = len(order)
def tidx(s):
    return bytes([order.index(c) for c in s])

# ---- vettori ----
org(0x40); emit(0xD9)            # vblank: RETI
org(0x100); emit(0x00); ref16(0xC3, 'start')
# header
title = b'GAMEPHONE'
for i, b in enumerate(title): code[0x134 + i] = b
for a in range(0x134 + len(title), 0x144): code[a] = 0
code[0x143] = 0x00; code[0x144] = 0; code[0x145] = 0; code[0x146] = 0
code[0x147] = 0x00; code[0x148] = 0x00; code[0x149] = 0x00; code[0x14A] = 1; code[0x14B] = 0x33; code[0x14C] = 0

org(0x150)
label('start')
emit(0xF3)                       # DI
emit(0x31); w16(0xFFFE)          # LD SP,FFFE
label('wv')
emit(0xF0, 0x44)                 # LDH A,(44)
emit(0xFE, 144)                  # CP 144
jr(0x38, 'wv')                   # JR C
emit(0xAF); emit(0xE0, 0x40)     # XOR A ; LCD off
# copia tile
emit(0x21); w16(0x8000)
ref16(0x11, 'tiles')
emit(0x01); w16(len(tiles))
label('cp')
emit(0x1A, 0x22, 0x13, 0x0B, 0x78, 0xB1); jr(0x20, 'cp')
# pulisci mappa
emit(0x21); w16(0x9800); emit(0x01); w16(1024)
label('clr')
emit(0xAF, 0x22, 0x0B, 0x78, 0xB1); jr(0x20, 'clr')
# pulisci OAM
emit(0x21); w16(0xFE00); emit(0x06, 160)
label('co')
emit(0xAF, 0x22, 0x05); jr(0x20, 'co')
# testi
msgs = [(3, 5, 'GAMEPHONE'), (5, 7, 'DEMO'), (10, 3, 'MUOVI CON'), (11, 3, 'LE FRECCE'), (13, 3, 'A = SUONO')]
for i, (row, col, s) in enumerate(msgs):
    emit(0x21); w16(0x9800 + row * 32 + col)
    ref16(0x11, 'm%d' % i)
    ref16(0xCD, 'puts')
# sprite 0
emit(0x21); w16(0xFE00)
emit(0x36, 100, 0x23, 0x36, 88, 0x23, 0x36, BALL, 0x23, 0x36, 0x00)
# palette e suono
emit(0x3E, 0xE4, 0xE0, 0x47, 0xE0, 0x48)
emit(0x3E, 0x80, 0xE0, 0x26, 0x3E, 0x77, 0xE0, 0x24, 0x3E, 0xFF, 0xE0, 0x25)
emit(0x3E, 0x93, 0xE0, 0x40)     # LCD on
emit(0x3E, 0x01, 0xE0, 0xFF)     # IE = vblank
emit(0xAF, 0xE0, 0x80)           # prev = 0
emit(0xFB)                       # EI
label('main')
emit(0x76, 0x00)                 # HALT ; NOP
emit(0x3E, 0x20, 0xE0, 0x00, 0xF0, 0x00, 0xF0, 0x00, 0x2F, 0xE6, 0x0F, 0x47)
for bitn, addr, op, lab in [(0, 0xFE01, 0x34, 'n0'), (1, 0xFE01, 0x35, 'n1'), (2, 0xFE00, 0x35, 'n2'), (3, 0xFE00, 0x34, 'n3')]:
    emit(0xCB, 0x40 | (bitn << 3))   # BIT n,B
    jr(0x28, lab)
    emit(0x21); w16(addr); emit(op)
    label(lab)
emit(0x3E, 0x10, 0xE0, 0x00, 0xF0, 0x00, 0xF0, 0x00, 0x2F, 0xE6, 0x0F, 0x47)
emit(0xF0, 0x80, 0x4F)           # LDH A,(80); LD C,A
emit(0x78, 0xE0, 0x80)           # LD A,B ; LDH (80),A
emit(0x79, 0x2F, 0xA0)           # LD A,C ; CPL ; AND B
emit(0xCB, 0x47); jr(0x28, 'noa')  # BIT 0,A
emit(0x3E, 0x00, 0xE0, 0x10, 0x3E, 0x80, 0xE0, 0x11, 0x3E, 0xF3, 0xE0, 0x12, 0x3E, 0x83, 0xE0, 0x13, 0x3E, 0x87, 0xE0, 0x14)
label('noa')
ref16(0xC3, 'main')
# puts: HL=dest, DE=stringa terminata da FF
label('puts')
emit(0x1A, 0xFE, 0xFF, 0xC8, 0x22, 0x13); jr(0x18, 'puts')
for i, (row, col, s) in enumerate(msgs):
    label('m%d' % i); emit(*tidx(s)); emit(0xFF)
label('tiles'); emit(*tiles)

for pos, lab, kind in fix:
    t = labels[lab]
    if kind == 'abs':
        code[pos] = t & 0xFF; code[pos + 1] = t >> 8
    else:
        d = t - (pos + 1)
        assert -128 <= d <= 127, lab
        code[pos] = d & 0xFF
s = 0
for a in range(0x134, 0x14D): s = (s - code[a] - 1) & 0xFF
code[0x14D] = s
open(sys.argv[1], 'wb').write(code)
print('ok', len(code), 'bytes, fine codice', hex(pc))
