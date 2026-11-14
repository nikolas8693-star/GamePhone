/* Gamephone — core emulatore Game Boy / Game Boy Color */
(function (root) {
'use strict';

const FZ = 0x80, FN = 0x40, FH = 0x20, FC = 0x10;

// ---------- Tabella cicli (M-cycles) ----------
const CYC = new Uint8Array(256);
(function () {
  const lo = [
    1,3,2,2,1,1,2,1,5,2,2,2,1,1,2,1,
    1,3,2,2,1,1,2,1,3,2,2,2,1,1,2,1,
    2,3,2,2,1,1,2,1,2,2,2,2,1,1,2,1,
    2,3,2,2,3,3,3,1,2,2,2,2,1,1,2,1];
  const hi = [
    2,3,3,4,3,4,2,4,2,4,3,0,3,6,2,4,
    2,3,3,0,3,4,2,4,2,4,3,0,3,0,2,4,
    3,3,2,0,0,4,2,4,4,1,4,0,0,0,2,4,
    3,3,2,1,0,4,2,4,3,2,4,1,0,0,2,4];
  for (let i = 0; i < 64; i++) { CYC[i] = lo[i]; CYC[0xC0 + i] = hi[i]; }
  for (let op = 0x40; op < 0xC0; op++) {
    let c = 1;
    if ((op & 7) === 6) c = 2;
    if (op >= 0x70 && op < 0x78) c = 2;
    CYC[op] = c;
  }
  CYC[0x76] = 1;
})();

// ---------- CPU (Sharp LR35902) ----------
class CPU {
  constructor(gb) { this.gb = gb; }
  reset(cgb) {
    if (cgb) { this.a = 0x11; this.f = 0x80; this.b = 0x00; this.c = 0x00; this.d = 0xFF; this.e = 0x56; this.h = 0x00; this.l = 0x0D; }
    else { this.a = 0x01; this.f = 0xB0; this.b = 0x00; this.c = 0x13; this.d = 0x00; this.e = 0xD8; this.h = 0x01; this.l = 0x4D; }
    this.sp = 0xFFFE; this.pc = 0x0100;
    this.ime = false; this.imeDelay = 0; this.halted = false; this.haltBug = false;
  }
  fetch() { const v = this.gb.rb(this.pc); this.pc = (this.pc + 1) & 0xFFFF; return v; }
  fetch16() { const lo = this.fetch(); return lo | (this.fetch() << 8); }
  push(v) { this.sp = (this.sp - 1) & 0xFFFF; this.gb.wb(this.sp, v >> 8); this.sp = (this.sp - 1) & 0xFFFF; this.gb.wb(this.sp, v & 0xFF); }
  pop() { const lo = this.gb.rb(this.sp); this.sp = (this.sp + 1) & 0xFFFF; const hi = this.gb.rb(this.sp); this.sp = (this.sp + 1) & 0xFFFF; return lo | (hi << 8); }
  hl() { return (this.h << 8) | this.l; }
  setHL(v) { this.h = (v >> 8) & 0xFF; this.l = v & 0xFF; }
  r8(i) {
    switch (i) {
      case 0: return this.b; case 1: return this.c; case 2: return this.d; case 3: return this.e;
      case 4: return this.h; case 5: return this.l; case 6: return this.gb.rb(this.hl()); default: return this.a;
    }
  }
  w8(i, v) {
    switch (i) {
      case 0: this.b = v; break; case 1: this.c = v; break; case 2: this.d = v; break; case 3: this.e = v; break;
      case 4: this.h = v; break; case 5: this.l = v; break; case 6: this.gb.wb(this.hl(), v); break; default: this.a = v;
    }
  }
  inc8(v) { const r = (v + 1) & 0xFF; this.f = (this.f & FC) | (r ? 0 : FZ) | ((v & 0xF) === 0xF ? FH : 0); return r; }
  dec8(v) { const r = (v - 1) & 0xFF; this.f = (this.f & FC) | FN | (r ? 0 : FZ) | ((v & 0xF) === 0 ? FH : 0); return r; }
  addHL(v) { const hl = this.hl(); const r = hl + v; this.f = (this.f & FZ) | (((hl & 0xFFF) + (v & 0xFFF)) > 0xFFF ? FH : 0) | (r > 0xFFFF ? FC : 0); this.setHL(r & 0xFFFF); }
  spE() { const e = this.fetch(); const sp = this.sp; this.f = (((sp & 0xF) + (e & 0xF)) > 0xF ? FH : 0) | (((sp & 0xFF) + e) > 0xFF ? FC : 0); return (sp + ((e << 24) >> 24)) & 0xFFFF; }
  alu(op, v) {
    const a = this.a; let r;
    switch (op) {
      case 0: r = a + v; this.f = ((r & 0xFF) ? 0 : FZ) | (((a & 0xF) + (v & 0xF)) > 0xF ? FH : 0) | (r > 0xFF ? FC : 0); this.a = r & 0xFF; break;
      case 1: { const c = (this.f >> 4) & 1; r = a + v + c; this.f = ((r & 0xFF) ? 0 : FZ) | (((a & 0xF) + (v & 0xF) + c) > 0xF ? FH : 0) | (r > 0xFF ? FC : 0); this.a = r & 0xFF; break; }
      case 2: r = a - v; this.f = FN | ((r & 0xFF) ? 0 : FZ) | ((a & 0xF) < (v & 0xF) ? FH : 0) | (r < 0 ? FC : 0); this.a = r & 0xFF; break;
      case 3: { const c = (this.f >> 4) & 1; r = a - v - c; this.f = FN | ((r & 0xFF) ? 0 : FZ) | (((a & 0xF) - (v & 0xF) - c) < 0 ? FH : 0) | (r < 0 ? FC : 0); this.a = r & 0xFF; break; }
      case 4: this.a = a & v; this.f = (this.a ? 0 : FZ) | FH; break;
      case 5: this.a = a ^ v; this.f = this.a ? 0 : FZ; break;
      case 6: this.a = a | v; this.f = this.a ? 0 : FZ; break;
      default: r = a - v; this.f = FN | ((r & 0xFF) ? 0 : FZ) | ((a & 0xF) < (v & 0xF) ? FH : 0) | (r < 0 ? FC : 0);
    }
  }
  cond(i) {
    switch (i) { case 0: return !(this.f & FZ); case 1: return !!(this.f & FZ); case 2: return !(this.f & FC); default: return !!(this.f & FC); }
  }
  step() {
    const gb = this.gb;
    const pend = gb.ie & gb.iflag & 0x1F;
    if (this.halted) { if (!pend) return 4; this.halted = false; }
    if (this.ime && pend) {
      this.ime = false; this.imeDelay = 0;
      let i = 0; while (!(pend & (1 << i))) i++;
      gb.iflag &= ~(1 << i);
      this.push(this.pc); this.pc = 0x40 + i * 8;
      return 20;
    }
    const op = gb.rb(this.pc);
    if (this.haltBug) this.haltBug = false; else this.pc = (this.pc + 1) & 0xFFFF;
    const cyc = this.exec(op);
    if (this.imeDelay) { if (--this.imeDelay === 0) this.ime = true; }
    return cyc * 4;
  }
  exec(op) {
    const gb = this.gb;
    if (op >= 0x40 && op < 0x80) {
      if (op === 0x76) {
        if (!this.ime && (gb.ie & gb.iflag & 0x1F)) this.haltBug = true; else this.halted = true;
        return 1;
      }
      this.w8((op >> 3) & 7, this.r8(op & 7)); return CYC[op];
    }
    if (op >= 0x80 && op < 0xC0) { this.alu((op >> 3) & 7, this.r8(op & 7)); return CYC[op]; }
    let t, v;
    switch (op) {
      case 0x00: break;
      case 0x01: this.c = this.fetch(); this.b = this.fetch(); break;
      case 0x02: gb.wb((this.b << 8) | this.c, this.a); break;
      case 0x03: t = (((this.b << 8) | this.c) + 1) & 0xFFFF; this.b = t >> 8; this.c = t & 0xFF; break;
      case 0x04: this.b = this.inc8(this.b); break;
      case 0x05: this.b = this.dec8(this.b); break;
      case 0x06: this.b = this.fetch(); break;
      case 0x07: t = this.a >> 7; this.a = ((this.a << 1) | t) & 0xFF; this.f = t ? FC : 0; break;
      case 0x08: t = this.fetch16(); gb.wb(t, this.sp & 0xFF); gb.wb((t + 1) & 0xFFFF, this.sp >> 8); break;
      case 0x09: this.addHL((this.b << 8) | this.c); break;
      case 0x0A: this.a = gb.rb((this.b << 8) | this.c); break;
      case 0x0B: t = (((this.b << 8) | this.c) - 1) & 0xFFFF; this.b = t >> 8; this.c = t & 0xFF; break;
      case 0x0C: this.c = this.inc8(this.c); break;
      case 0x0D: this.c = this.dec8(this.c); break;
      case 0x0E: this.c = this.fetch(); break;
      case 0x0F: t = this.a & 1; this.a = (this.a >> 1) | (t << 7); this.f = t ? FC : 0; break;
      case 0x10: this.fetch(); gb.stop(); break;
      case 0x11: this.e = this.fetch(); this.d = this.fetch(); break;
      case 0x12: gb.wb((this.d << 8) | this.e, this.a); break;
      case 0x13: t = (((this.d << 8) | this.e) + 1) & 0xFFFF; this.d = t >> 8; this.e = t & 0xFF; break;
      case 0x14: this.d = this.inc8(this.d); break;
      case 0x15: this.d = this.dec8(this.d); break;
      case 0x16: this.d = this.fetch(); break;
      case 0x17: t = this.a >> 7; this.a = ((this.a << 1) | ((this.f >> 4) & 1)) & 0xFF; this.f = t ? FC : 0; break;
      case 0x18: t = this.fetch(); this.pc = (this.pc + ((t << 24) >> 24)) & 0xFFFF; break;
      case 0x19: this.addHL((this.d << 8) | this.e); break;
      case 0x1A: this.a = gb.rb((this.d << 8) | this.e); break;
      case 0x1B: t = (((this.d << 8) | this.e) - 1) & 0xFFFF; this.d = t >> 8; this.e = t & 0xFF; break;
      case 0x1C: this.e = this.inc8(this.e); break;
      case 0x1D: this.e = this.dec8(this.e); break;
      case 0x1E: this.e = this.fetch(); break;
      case 0x1F: t = this.a & 1; this.a = (this.a >> 1) | ((this.f & FC) ? 0x80 : 0); this.f = t ? FC : 0; break;
      case 0x20: case 0x28: case 0x30: case 0x38:
        t = this.fetch();
        if (this.cond((op >> 3) & 3)) { this.pc = (this.pc + ((t << 24) >> 24)) & 0xFFFF; return 3; }
        break;
      case 0x21: this.l = this.fetch(); this.h = this.fetch(); break;
      case 0x22: t = this.hl(); gb.wb(t, this.a); this.setHL((t + 1) & 0xFFFF); break;
      case 0x23: this.setHL((this.hl() + 1) & 0xFFFF); break;
      case 0x24: this.h = this.inc8(this.h); break;
      case 0x25: this.h = this.dec8(this.h); break;
      case 0x26: this.h = this.fetch(); break;
      case 0x27: {
        let a = this.a, f = this.f;
        if (!(f & FN)) {
          if ((f & FC) || a > 0x99) { a += 0x60; f |= FC; }
          if ((f & FH) || (a & 0x0F) > 0x09) a += 0x06;
        } else {
          if (f & FC) a -= 0x60;
          if (f & FH) a -= 0x06;
        }
        a &= 0xFF;
        this.a = a; this.f = (a ? 0 : FZ) | (f & (FN | FC));
        break;
      }
      case 0x29: this.addHL(this.hl()); break;
      case 0x2A: t = this.hl(); this.a = gb.rb(t); this.setHL((t + 1) & 0xFFFF); break;
      case 0x2B: this.setHL((this.hl() - 1) & 0xFFFF); break;
      case 0x2C: this.l = this.inc8(this.l); break;
      case 0x2D: this.l = this.dec8(this.l); break;
      case 0x2E: this.l = this.fetch(); break;
      case 0x2F: this.a ^= 0xFF; this.f |= FN | FH; break;
      case 0x31: this.sp = this.fetch16(); break;
      case 0x32: t = this.hl(); gb.wb(t, this.a); this.setHL((t - 1) & 0xFFFF); break;
      case 0x33: this.sp = (this.sp + 1) & 0xFFFF; break;
      case 0x34: t = this.hl(); gb.wb(t, this.inc8(gb.rb(t))); break;
      case 0x35: t = this.hl(); gb.wb(t, this.dec8(gb.rb(t))); break;
      case 0x36: gb.wb(this.hl(), this.fetch()); break;
      case 0x37: this.f = (this.f & FZ) | FC; break;
      case 0x39: this.addHL(this.sp); break;
      case 0x3A: t = this.hl(); this.a = gb.rb(t); this.setHL((t - 1) & 0xFFFF); break;
      case 0x3B: this.sp = (this.sp - 1) & 0xFFFF; break;
      case 0x3C: this.a = this.inc8(this.a); break;
      case 0x3D: this.a = this.dec8(this.a); break;
      case 0x3E: this.a = this.fetch(); break;
      case 0x3F: this.f = ((this.f & (FZ | FC)) ^ FC); break;

      case 0xC0: case 0xC8: case 0xD0: case 0xD8:
        if (this.cond((op >> 3) & 3)) { this.pc = this.pop(); return 5; }
        break;
      case 0xC1: t = this.pop(); this.b = t >> 8; this.c = t & 0xFF; break;
      case 0xD1: t = this.pop(); this.d = t >> 8; this.e = t & 0xFF; break;
      case 0xE1: t = this.pop(); this.h = t >> 8; this.l = t & 0xFF; break;
      case 0xF1: t = this.pop(); this.a = t >> 8; this.f = t & 0xF0; break;
      case 0xC2: case 0xCA: case 0xD2: case 0xDA:
        t = this.fetch16();
        if (this.cond((op >> 3) & 3)) { this.pc = t; return 4; }
        break;
      case 0xC3: this.pc = this.fetch16(); break;
      case 0xC4: case 0xCC: case 0xD4: case 0xDC:
        t = this.fetch16();
        if (this.cond((op >> 3) & 3)) { this.push(this.pc); this.pc = t; return 6; }
        break;
      case 0xC5: this.push((this.b << 8) | this.c); break;
      case 0xD5: this.push((this.d << 8) | this.e); break;
      case 0xE5: this.push((this.h << 8) | this.l); break;
      case 0xF5: this.push((this.a << 8) | (this.f & 0xF0)); break;
      case 0xC6: this.alu(0, this.fetch()); break;
      case 0xCE: this.alu(1, this.fetch()); break;
      case 0xD6: this.alu(2, this.fetch()); break;
      case 0xDE: this.alu(3, this.fetch()); break;
      case 0xE6: this.alu(4, this.fetch()); break;
      case 0xEE: this.alu(5, this.fetch()); break;
      case 0xF6: this.alu(6, this.fetch()); break;
      case 0xFE: this.alu(7, this.fetch()); break;
      case 0xC7: case 0xCF: case 0xD7: case 0xDF: case 0xE7: case 0xEF: case 0xF7: case 0xFF:
        this.push(this.pc); this.pc = op & 0x38; break;
      case 0xC9: this.pc = this.pop(); break;
      case 0xD9: this.pc = this.pop(); this.ime = true; this.imeDelay = 0; break;
      case 0xCB: return this.execCB(this.fetch());
      case 0xCD: t = this.fetch16(); this.push(this.pc); this.pc = t; break;
      case 0xE0: gb.wb(0xFF00 | this.fetch(), this.a); break;
      case 0xF0: this.a = gb.rb(0xFF00 | this.fetch()); break;
      case 0xE2: gb.wb(0xFF00 | this.c, this.a); break;
      case 0xF2: this.a = gb.rb(0xFF00 | this.c); break;
      case 0xE8: this.sp = this.spE(); break;
      case 0xF8: this.setHL(this.spE()); break;
      case 0xE9: this.pc = this.hl(); break;
      case 0xF9: this.sp = this.hl(); break;
      case 0xEA: gb.wb(this.fetch16(), this.a); break;
      case 0xFA: this.a = gb.rb(this.fetch16()); break;
      case 0xF3: this.ime = false; this.imeDelay = 0; break;
      case 0xFB: if (!this.ime) this.imeDelay = 2; break;
      default: return 1; // opcode illegale: ignorato
    }
    return CYC[op];
  }
  execCB(op) {
    const i = op & 7, x = op >> 6, y = (op >> 3) & 7;
    let v = this.r8(i), r;
    if (x === 1) { // BIT
      this.f = (this.f & FC) | FH | ((v >> y) & 1 ? 0 : FZ);
      return i === 6 ? 3 : 2;
    }
    if (x === 2) r = v & ~(1 << y);
    else if (x === 3) r = v | (1 << y);
    else {
      let c;
      switch (y) {
        case 0: c = v >> 7; r = ((v << 1) | c) & 0xFF; break;
        case 1: c = v & 1; r = (v >> 1) | (c << 7); break;
        case 2: c = v >> 7; r = ((v << 1) | ((this.f >> 4) & 1)) & 0xFF; break;
        case 3: c = v & 1; r = (v >> 1) | ((this.f & FC) ? 0x80 : 0); break;
        case 4: c = v >> 7; r = (v << 1) & 0xFF; break;
        case 5: c = v & 1; r = (v >> 1) | (v & 0x80); break;
        case 6: c = 0; r = ((v << 4) | (v >> 4)) & 0xFF; break;
        default: c = v & 1; r = v >> 1;
      }
      this.f = (r ? 0 : FZ) | (c ? FC : 0);
    }
    this.w8(i, r);
    return i === 6 ? 4 : 2;
  }
}

// ---------- Cartuccia / MBC ----------
const RAM_SIZES = [0, 0x800, 0x2000, 0x8000, 0x20000, 0x10000];
class Cartridge {
  constructor(data) {
    let len = Math.max(0x8000, data.length);
    len = Math.ceil(len / 0x4000) * 0x4000;
    const rom = new Uint8Array(len);
    rom.fill(0xFF); rom.set(data);
    this.rom = rom;
    this.nbanks = len / 0x4000;
    const type = rom[0x147];
    this.type = type;
    this.mbc = 0; this.battery = false; this.rtc = false; this.rumble = false;
    switch (type) {
      case 0x00: case 0x08: break;
      case 0x09: this.battery = true; break;
      case 0x01: case 0x02: this.mbc = 1; break;
      case 0x03: this.mbc = 1; this.battery = true; break;
      case 0x05: this.mbc = 2; break;
      case 0x06: this.mbc = 2; this.battery = true; break;
      case 0x0F: case 0x10: this.mbc = 3; this.rtc = true; this.battery = true; break;
      case 0x11: case 0x12: this.mbc = 3; break;
      case 0x13: this.mbc = 3; this.battery = true; break;
      case 0x19: case 0x1A: this.mbc = 5; break;
      case 0x1B: this.mbc = 5; this.battery = true; break;
      case 0x1C: case 0x1D: this.mbc = 5; this.rumble = true; break;
      case 0x1E: this.mbc = 5; this.rumble = true; this.battery = true; break;
      default: this.mbc = type > 0 ? 5 : 0; this.unsupported = true;
    }
    let ramLen = this.mbc === 2 ? 512 : (RAM_SIZES[rom[0x149]] || 0);
    if (this.mbc === 5 && ramLen === 0 && this.battery) ramLen = 0x2000;
    this.ram = new Uint8Array(ramLen);
    this.ram.fill(0xFF);
    // titolo
    const cgbFlag = rom[0x143];
    this.cgbFlag = cgbFlag;
    const tEnd = (cgbFlag & 0x80) ? 0x143 : 0x144;
    let title = '';
    for (let a = 0x134; a < tEnd; a++) { const ch = rom[a]; if (ch === 0) break; if (ch >= 32 && ch < 127) title += String.fromCharCode(ch); }
    this.title = title.trim();
    let sum = 0; for (let a = 0x134; a <= 0x14C; a++) sum = (sum - rom[a] - 1) & 0xFF;
    this.headerOk = sum === rom[0x14D];
    this.reset();
  }
  reset() {
    this.ramEn = false; this.bank1 = 1; this.bank2 = 0; this.mode = 0; this.ramSel = 0; this.romBank = 1;
    this.off0 = 0; this.off1 = 0x4000; this.ramOff = 0;
    this.rtcSecs = this.rtcSecs || 0; this.rtcLast = this.rtcLast || Date.now() / 1000;
    this.rtcHalt = this.rtcHalt || false; this.rtcCarry = this.rtcCarry || false;
    this.latch = [0, 0, 0, 0, 0]; this.latchPrev = 0xFF;
    this.dirty = false;
    this.update();
  }
  update() {
    const nb = this.nbanks;
    const ramLen = this.ram.length;
    if (this.mbc === 1) {
      this.off0 = this.mode ? (((this.bank2 << 5) % nb) * 0x4000) : 0;
      this.off1 = (((this.bank2 << 5) | this.bank1) % nb) * 0x4000;
      this.ramOff = (this.mode && ramLen) ? ((this.bank2 * 0x2000) % ramLen) : 0;
    } else if (this.mbc === 2 || this.mbc === 3 || this.mbc === 5) {
      this.off0 = 0;
      this.off1 = (this.romBank % nb) * 0x4000;
      if (this.mbc !== 2) this.ramOff = ramLen ? (((this.ramSel & 0x0F) * 0x2000) % ramLen) : 0;
    }
  }
  readRom(a) { return a < 0x4000 ? this.rom[this.off0 + a] : this.rom[this.off1 + a - 0x4000]; }
  writeRom(a, v) {
    switch (this.mbc) {
      case 1:
        if (a < 0x2000) this.ramEn = (v & 0x0F) === 0x0A;
        else if (a < 0x4000) { this.bank1 = (v & 0x1F) || 1; }
        else if (a < 0x6000) this.bank2 = v & 3;
        else this.mode = v & 1;
        break;
      case 2:
        if (a < 0x4000) {
          if (a & 0x100) this.romBank = (v & 0x0F) || 1;
          else this.ramEn = (v & 0x0F) === 0x0A;
        }
        break;
      case 3:
        if (a < 0x2000) this.ramEn = (v & 0x0F) === 0x0A;
        else if (a < 0x4000) this.romBank = (v & 0x7F) || 1;
        else if (a < 0x6000) this.ramSel = v;
        else {
          if (this.latchPrev === 0 && v === 1 && this.rtc) { this.rtcUpdate(); this.latch = this.rtcRegs(); }
          this.latchPrev = v;
        }
        break;
      case 5:
        if (a < 0x2000) this.ramEn = (v & 0x0F) === 0x0A;
        else if (a < 0x3000) this.romBank = (this.romBank & 0x100) | v;
        else if (a < 0x4000) this.romBank = (this.romBank & 0xFF) | ((v & 1) << 8);
        else if (a < 0x6000) this.ramSel = this.rumble ? (v & 0x07) : (v & 0x0F);
        break;
    }
    this.update();
  }
  readRam(a) {
    if (this.mbc === 0) return this.ram.length ? this.ram[(a - 0xA000) % this.ram.length] : 0xFF;
    if (!this.ramEn) return 0xFF;
    if (this.mbc === 2) return this.ram[(a - 0xA000) & 0x1FF] | 0xF0;
    if (this.mbc === 3 && this.ramSel >= 0x08) {
      if (!this.rtc || this.ramSel > 0x0C) return 0xFF;
      return this.latch[this.ramSel - 8];
    }
    if (!this.ram.length) return 0xFF;
    return this.ram[this.ramOff + ((a - 0xA000) & 0x1FFF)];
  }
  writeRam(a, v) {
    if (this.mbc === 0) { if (this.ram.length) { this.ram[(a - 0xA000) % this.ram.length] = v; this.dirty = true; } return; }
    if (!this.ramEn) return;
    if (this.mbc === 2) { this.ram[(a - 0xA000) & 0x1FF] = v & 0x0F; this.dirty = true; return; }
    if (this.mbc === 3 && this.ramSel >= 0x08) {
      if (!this.rtc || this.ramSel > 0x0C) return;
      this.rtcUpdate();
      const r = this.rtcRegs(); r[this.ramSel - 8] = v;
      const days = r[3] | ((r[4] & 1) << 8);
      this.rtcSecs = (r[0] % 60) + (r[1] % 60) * 60 + (r[2] % 24) * 3600 + days * 86400;
      this.rtcHalt = !!(r[4] & 0x40); this.rtcCarry = !!(r[4] & 0x80);
      this.dirty = true;
      return;
    }
    if (!this.ram.length) return;
    this.ram[this.ramOff + ((a - 0xA000) & 0x1FFF)] = v;
    this.dirty = true;
  }
  rtcUpdate() {
    const now = Date.now() / 1000;
    if (!this.rtcHalt) this.rtcSecs += Math.max(0, now - this.rtcLast);
    this.rtcLast = now;
    if (this.rtcSecs >= 512 * 86400) { this.rtcSecs %= 512 * 86400; this.rtcCarry = true; }
  }
  rtcRegs() {
    const t = Math.floor(this.rtcSecs), days = Math.floor(t / 86400);
    return [t % 60, Math.floor(t / 60) % 60, Math.floor(t / 3600) % 24, days & 0xFF,
      ((days >> 8) & 1) | (this.rtcHalt ? 0x40 : 0) | (this.rtcCarry ? 0x80 : 0)];
  }
  exportSave() {
    if (this.rtc) this.rtcUpdate();
    return { ram: this.ram.slice(), rtc: this.rtc ? { secs: this.rtcSecs, last: this.rtcLast, halt: this.rtcHalt, carry: this.rtcCarry } : null };
  }
  importSave(s) {
    if (!s) return;
    if (s.ram) { const n = Math.min(s.ram.length, this.ram.length); this.ram.set(s.ram.subarray ? s.ram.subarray(0, n) : s.ram.slice(0, n)); }
    if (s.rtc && this.rtc) { this.rtcSecs = s.rtc.secs; this.rtcLast = s.rtc.last; this.rtcHalt = s.rtc.halt; this.rtcCarry = s.rtc.carry; }
  }
}

// ---------- PPU ----------
function cgbColor(lo, hi) {
  const c = lo | (hi << 8);
  const r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31;
  return (0xFF000000 | (((b << 3) | (b >> 2)) << 16) | (((g << 3) | (g >> 2)) << 8) | ((r << 3) | (r >> 2))) >>> 0;
}
class PPU {
  constructor(gb) {
    this.gb = gb;
    this.fb = new Uint32Array(160 * 144);
    this.fb8 = new Uint8ClampedArray(this.fb.buffer);
    this.shades = { bg: new Uint32Array(4), o0: new Uint32Array(4), o1: new Uint32Array(4) };
    this.setShades([0xE0F8D0, 0x88C070, 0x346856, 0x081820]);
    this.bgci = new Uint8Array(160); this.bgpr = new Uint8Array(160); this.taken = new Uint8Array(160);
    this.sprBuf = new Int16Array(10);
    this.reset();
  }
  static rgb(hex) { return (0xFF000000 | ((hex & 0xFF) << 16) | (hex & 0xFF00) | ((hex >> 16) & 0xFF)) >>> 0; }
  setShades(bg, o0, o1) {
    o0 = o0 || bg; o1 = o1 || o0;
    for (let i = 0; i < 4; i++) { this.shades.bg[i] = PPU.rgb(bg[i]); this.shades.o0[i] = PPU.rgb(o0[i]); this.shades.o1[i] = PPU.rgb(o1[i]); }
  }
  reset() {
    this.lcdc = 0x91; this.statSel = 0; this.mode = 1; this.ly = 0; this.lyc = 0; this.coinc = true;
    this.scx = 0; this.scy = 0; this.bgp = 0xFC; this.obp0 = 0xFF; this.obp1 = 0xFF; this.wy = 0; this.wx = 0;
    this.dot = 400; this.ly = 153; this.mode = 1; this.winLine = 0; this.statLine = false; this.offDots = 0; this.frameReady = false;
    this.bgPal = new Uint8Array(64).fill(0xFF); this.objPal = new Uint8Array(64).fill(0xFF);
    this.bgPalC = new Uint32Array(32).fill(0xFFFFFFFF); this.objPalC = new Uint32Array(32).fill(0xFFFFFFFF);
    this.bcps = 0; this.ocps = 0;
    this.fb.fill(this.gb.cgb ? 0xFFFFFFFF : this.shades.bg[0]);
  }
  read(a) {
    switch (a) {
      case 0xFF40: return this.lcdc;
      case 0xFF41: return 0x80 | this.statSel | (this.coinc ? 4 : 0) | ((this.lcdc & 0x80) ? this.mode : 0);
      case 0xFF42: return this.scy; case 0xFF43: return this.scx;
      case 0xFF44: return (this.lcdc & 0x80) ? this.ly : 0;
      case 0xFF45: return this.lyc;
      case 0xFF47: return this.bgp; case 0xFF48: return this.obp0; case 0xFF49: return this.obp1;
      case 0xFF4A: return this.wy; case 0xFF4B: return this.wx;
      case 0xFF68: return this.gb.cgb ? (this.bcps | 0x40) : 0xFF;
      case 0xFF69: return this.gb.cgb ? this.bgPal[this.bcps & 0x3F] : 0xFF;
      case 0xFF6A: return this.gb.cgb ? (this.ocps | 0x40) : 0xFF;
      case 0xFF6B: return this.gb.cgb ? this.objPal[this.ocps & 0x3F] : 0xFF;
    }
    return 0xFF;
  }
  write(a, v) {
    switch (a) {
      case 0xFF40: {
        const was = this.lcdc & 0x80; this.lcdc = v;
        if (was && !(v & 0x80)) {
          this.ly = 0; this.dot = 0; this.mode = 0; this.winLine = 0; this.statLine = false;
          this.fb.fill(this.gb.cgb ? 0xFFFFFFFF : this.shades.bg[0]);
        } else if (!was && (v & 0x80)) {
          this.ly = 0; this.dot = 0; this.mode = 2; this.offDots = 0; this.winLine = 0;
          this.coinc = this.ly === this.lyc; this.updateStat();
        }
        break;
      }
      case 0xFF41: this.statSel = v & 0x78; this.updateStat(); break;
      case 0xFF42: this.scy = v; break; case 0xFF43: this.scx = v; break;
      case 0xFF45: this.lyc = v; if (this.lcdc & 0x80) { this.coinc = this.ly === this.lyc; this.updateStat(); } break;
      case 0xFF47: this.bgp = v; break; case 0xFF48: this.obp0 = v; break; case 0xFF49: this.obp1 = v; break;
      case 0xFF4A: this.wy = v; break; case 0xFF4B: this.wx = v; break;
      case 0xFF68: this.bcps = v & 0xBF; break;
      case 0xFF69: {
        const i = this.bcps & 0x3F; this.bgPal[i] = v;
        const p = i >> 1; this.bgPalC[p] = cgbColor(this.bgPal[p * 2], this.bgPal[p * 2 + 1]);
        if (this.bcps & 0x80) this.bcps = 0x80 | ((i + 1) & 0x3F);
        break;
      }
      case 0xFF6A: this.ocps = v & 0xBF; break;
      case 0xFF6B: {
        const i = this.ocps & 0x3F; this.objPal[i] = v;
        const p = i >> 1; this.objPalC[p] = cgbColor(this.objPal[p * 2], this.objPal[p * 2 + 1]);
        if (this.ocps & 0x80) this.ocps = 0x80 | ((i + 1) & 0x3F);
        break;
      }
    }
  }
  updateStat() {
    if (!(this.lcdc & 0x80)) { this.statLine = false; return; }
    const s = this.statSel, m = this.mode;
    const line = (this.coinc && (s & 0x40)) || (m === 0 && (s & 0x08)) || (m === 1 && (s & 0x10)) || (m === 2 && (s & 0x20));
    if (line && !this.statLine) this.gb.iflag |= 2;
    this.statLine = !!line;
  }
  tick(dots) {
    if (!(this.lcdc & 0x80)) {
      this.offDots += dots;
      if (this.offDots >= 70224) { this.offDots -= 70224; this.frameReady = true; }
      return;
    }
    this.dot += dots;
    for (;;) {
      if (this.ly < 144) {
        if (this.mode === 2) { if (this.dot >= 80) { this.mode = 3; } else break; }
        else if (this.mode === 3) {
          if (this.dot >= 252) { this.mode = 0; this.renderLine(); this.gb.hblankDma(); this.updateStat(); } else break;
        } else {
          if (this.dot >= 456) {
            this.dot -= 456; this.ly++;
            if (this.ly === 144) { this.mode = 1; this.gb.iflag |= 1; this.frameReady = true; }
            else this.mode = 2;
            this.coinc = this.ly === this.lyc; this.updateStat();
          } else break;
        }
      } else {
        if (this.dot >= 456) {
          this.dot -= 456; this.ly++;
          if (this.ly > 153) { this.ly = 0; this.mode = 2; this.winLine = 0; }
          this.coinc = this.ly === this.lyc; this.updateStat();
        } else break;
      }
    }
  }
  renderLine() {
    const gb = this.gb, cgb = gb.cgb, vram = gb.vram, lcdc = this.lcdc, ly = this.ly;
    const fb = this.fb, base = ly * 160;
    const bgci = this.bgci, bgpr = this.bgpr;
    const sh = this.shades;
    if (cgb || (lcdc & 1)) {
      const winOn = (lcdc & 0x20) && ly >= this.wy && this.wx <= 166;
      const wxs = this.wx - 7;
      const bgMap = (lcdc & 0x08) ? 0x1C00 : 0x1800;
      const winMap = (lcdc & 0x40) ? 0x1C00 : 0x1800;
      const unsignedTiles = lcdc & 0x10;
      const scx = this.scx, sy = (ly + this.scy) & 255;
      let usedWin = false;
      let lastKey = -1, lo = 0, hi = 0, attr = 0;
      for (let x = 0; x < 160; x++) {
        let map, px, py;
        if (winOn && x >= wxs) { map = winMap; px = x - wxs; py = this.winLine; usedWin = true; }
        else { map = bgMap; px = (x + scx) & 255; py = sy; }
        const mapAddr = map + ((py >> 3) << 5) + (px >> 3);
        const key = (mapAddr << 3) | (py & 7);
        if (key !== lastKey) {
          lastKey = key;
          const idx = vram[mapAddr];
          attr = cgb ? vram[0x2000 + mapAddr] : 0;
          let tAddr = unsignedTiles ? idx * 16 : 0x1000 + ((idx << 24) >> 24) * 16;
          if (attr & 0x08) tAddr += 0x2000;
          let row = py & 7; if (attr & 0x40) row = 7 - row;
          lo = vram[tAddr + row * 2]; hi = vram[tAddr + row * 2 + 1];
        }
        let bit = px & 7; if (!(attr & 0x20)) bit = 7 - bit;
        const ci = (((hi >> bit) & 1) << 1) | ((lo >> bit) & 1);
        bgci[x] = ci; bgpr[x] = attr & 0x80;
        fb[base + x] = cgb ? this.bgPalC[((attr & 7) << 2) | ci] : sh.bg[(this.bgp >> (ci << 1)) & 3];
      }
      if (usedWin) this.winLine++;
    } else {
      const c = sh.bg[this.bgp & 3];
      for (let x = 0; x < 160; x++) { bgci[x] = 0; bgpr[x] = 0; fb[base + x] = c; }
    }
    if (!(lcdc & 0x02)) return;
    const oam = gb.oam, h = (lcdc & 0x04) ? 16 : 8;
    const list = this.sprBuf; let n = 0;
    for (let i = 0; i < 40 && n < 10; i++) {
      const y = oam[i * 4] - 16;
      if (ly >= y && ly < y + h) list[n++] = i;
    }
    if (!n) return;
    if (!cgb) { // priorità DMG: x minore prima, poi indice OAM
      for (let i = 1; i < n; i++) {
        const s = list[i]; let j = i - 1;
        while (j >= 0 && oam[list[j] * 4 + 1] > oam[s * 4 + 1]) { list[j + 1] = list[j]; j--; }
        list[j + 1] = s;
      }
    }
    const taken = this.taken; taken.fill(0);
    const master = cgb ? (lcdc & 1) : 1;
    for (let k = 0; k < n; k++) {
      const s = list[k] * 4;
      const y = oam[s] - 16, x = oam[s + 1] - 8, attr = oam[s + 3];
      let tile = oam[s + 2];
      let row = ly - y; if (attr & 0x40) row = h - 1 - row;
      if (h === 16) { tile &= 0xFE; }
      let addr = tile * 16 + row * 2;
      if (cgb && (attr & 0x08)) addr += 0x2000;
      const lo = vram[addr], hi = vram[addr + 1];
      for (let p = 0; p < 8; p++) {
        const sx = x + p;
        if (sx < 0 || sx >= 160 || taken[sx]) continue;
        const bit = (attr & 0x20) ? p : 7 - p;
        const ci = (((hi >> bit) & 1) << 1) | ((lo >> bit) & 1);
        if (!ci) continue;
        taken[sx] = 1;
        if (master && bgci[sx] && ((attr & 0x80) || bgpr[sx])) continue;
        if (cgb) fb[base + sx] = this.objPalC[((attr & 7) << 2) | ci];
        else {
          const pal = (attr & 0x10) ? this.obp1 : this.obp0;
          fb[base + sx] = ((attr & 0x10) ? sh.o1 : sh.o0)[(pal >> (ci << 1)) & 3];
        }
      }
    }
  }
}

// ---------- APU ----------
const DUTY = [0x01, 0x81, 0x87, 0x7E];
const NOISE_DIV = [8, 16, 32, 48, 64, 80, 96, 112];
const WAVE_SHIFT = [4, 0, 1, 2];
const APU_MASK = [0x80,0x3F,0x00,0xFF,0xBF, 0xFF,0x3F,0x00,0xFF,0xBF, 0x7F,0xFF,0x9F,0xFF,0xBF, 0xFF,0xFF,0x00,0x00,0xBF, 0x00,0x00,0x70];
function mkCh() {
  return { en: false, dac: false, len: 0, lenEn: false, duty: 2, pos: 0, timer: 0, freq: 0, vol: 0, envInit: 0, envUp: false, envPer: 0, envT: 0,
    swPer: 0, swNeg: false, swShift: 0, swT: 0, swEn: false, shadow: 0, volCode: 0, lfsr: 0x7FFF, nshift: 0, width7: false, ndiv: 0 };
}
class APU {
  constructor(gb) {
    this.gb = gb;
    this.bufSize = 8192;
    this.bufL = new Float32Array(this.bufSize); this.bufR = new Float32Array(this.bufSize);
    this.wpos = 0; this.rpos = 0;
    this.setSampleRate(44100);
    this.reset();
  }
  setSampleRate(sr) { this.sampleRate = sr; this.dps = 4194304 / sr; this.hpf = Math.pow(0.999958, 4194304 / sr); }
  reset() {
    this.on = true; this.nr50 = 0x77; this.nr51 = 0xF3;
    this.regs = new Uint8Array(0x17);
    this.wave = new Uint8Array(16);
    for (let i = 0; i < 16; i++) this.wave[i] = (i & 1) ? 0xFF : 0x00;
    this.c1 = mkCh(); this.c2 = mkCh(); this.c3 = mkCh(); this.c4 = mkCh();
    this.fsCnt = 0; this.fsStep = 0; this.smpCnt = 0; this.capL = 0; this.capR = 0;
    this.regs[0x14] = 0x77; this.regs[0x15] = 0xF3;
  }
  read(a) {
    if (a >= 0xFF30) return this.wave[a - 0xFF30];
    if (a === 0xFF26) return (this.on ? 0x80 : 0) | 0x70 | (this.c1.en ? 1 : 0) | (this.c2.en ? 2 : 0) | (this.c3.en ? 4 : 0) | (this.c4.en ? 8 : 0);
    const i = a - 0xFF10;
    if (i < 0 || i >= 0x17) return 0xFF;
    return this.regs[i] | APU_MASK[i];
  }
  env(ch, v) { ch.envInit = v >> 4; ch.envUp = !!(v & 8); ch.envPer = v & 7; ch.dac = (v & 0xF8) !== 0; if (!ch.dac) ch.en = false; }
  trigSq(ch) {
    ch.en = ch.dac; if (ch.len === 0) ch.len = 64;
    ch.timer = (2048 - ch.freq) * 4; ch.vol = ch.envInit; ch.envT = ch.envPer || 8;
  }
  sweepCalc() {
    const c = this.c1; const d = c.shadow >> c.swShift;
    const nf = c.swNeg ? c.shadow - d : c.shadow + d;
    if (nf > 2047) c.en = false;
    return nf;
  }
  write(a, v) {
    if (a >= 0xFF30) { this.wave[a - 0xFF30] = v; return; }
    if (a === 0xFF26) {
      const on = !!(v & 0x80);
      if (this.on && !on) {
        this.regs.fill(0); this.c1 = mkCh(); this.c2 = mkCh(); this.c3 = mkCh(); this.c4 = mkCh();
        this.nr50 = 0; this.nr51 = 0;
      }
      if (!this.on && on) this.fsStep = 0;
      this.on = on; return;
    }
    if (!this.on) return;
    const i = a - 0xFF10; if (i < 0 || i >= 0x17) return;
    this.regs[i] = v;
    const c1 = this.c1, c2 = this.c2, c3 = this.c3, c4 = this.c4;
    switch (a) {
      case 0xFF10: c1.swPer = (v >> 4) & 7; c1.swNeg = !!(v & 8); c1.swShift = v & 7; break;
      case 0xFF11: c1.duty = v >> 6; c1.len = 64 - (v & 63); break;
      case 0xFF12: this.env(c1, v); break;
      case 0xFF13: c1.freq = (c1.freq & 0x700) | v; break;
      case 0xFF14:
        c1.freq = (c1.freq & 0xFF) | ((v & 7) << 8); c1.lenEn = !!(v & 0x40);
        if (v & 0x80) {
          this.trigSq(c1);
          c1.shadow = c1.freq; c1.swT = c1.swPer || 8; c1.swEn = c1.swPer > 0 || c1.swShift > 0;
          if (c1.swShift) this.sweepCalc();
        }
        break;
      case 0xFF16: c2.duty = v >> 6; c2.len = 64 - (v & 63); break;
      case 0xFF17: this.env(c2, v); break;
      case 0xFF18: c2.freq = (c2.freq & 0x700) | v; break;
      case 0xFF19: c2.freq = (c2.freq & 0xFF) | ((v & 7) << 8); c2.lenEn = !!(v & 0x40); if (v & 0x80) this.trigSq(c2); break;
      case 0xFF1A: c3.dac = !!(v & 0x80); if (!c3.dac) c3.en = false; break;
      case 0xFF1B: c3.len = 256 - v; break;
      case 0xFF1C: c3.volCode = (v >> 5) & 3; break;
      case 0xFF1D: c3.freq = (c3.freq & 0x700) | v; break;
      case 0xFF1E:
        c3.freq = (c3.freq & 0xFF) | ((v & 7) << 8); c3.lenEn = !!(v & 0x40);
        if (v & 0x80) { c3.en = c3.dac; if (c3.len === 0) c3.len = 256; c3.timer = (2048 - c3.freq) * 2; c3.pos = 0; }
        break;
      case 0xFF20: c4.len = 64 - (v & 63); break;
      case 0xFF21: this.env(c4, v); break;
      case 0xFF22: c4.nshift = v >> 4; c4.width7 = !!(v & 8); c4.ndiv = v & 7; break;
      case 0xFF23:
        c4.lenEn = !!(v & 0x40);
        if (v & 0x80) { c4.en = c4.dac; if (c4.len === 0) c4.len = 64; c4.lfsr = 0x7FFF; c4.timer = NOISE_DIV[c4.ndiv] << c4.nshift; c4.vol = c4.envInit; c4.envT = c4.envPer || 8; }
        break;
      case 0xFF24: this.nr50 = v; break;
      case 0xFF25: this.nr51 = v; break;
    }
  }
  lenStep(ch) { if (ch.lenEn && ch.len > 0) { if (--ch.len === 0) ch.en = false; } }
  envStep(ch) {
    if (!ch.envPer) return;
    if (--ch.envT <= 0) {
      ch.envT = ch.envPer;
      if (ch.envUp) { if (ch.vol < 15) ch.vol++; } else if (ch.vol > 0) ch.vol--;
    }
  }
  frameStep() {
    const s = this.fsStep; this.fsStep = (s + 1) & 7;
    if (!(s & 1)) { this.lenStep(this.c1); this.lenStep(this.c2); this.lenStep(this.c3); this.lenStep(this.c4); }
    if (s === 2 || s === 6) {
      const c = this.c1;
      if (--c.swT <= 0) {
        c.swT = c.swPer || 8;
        if (c.swEn && c.swPer) {
          const nf = this.sweepCalc();
          if (nf <= 2047 && c.swShift) { c.freq = nf; c.shadow = nf; this.sweepCalc(); }
        }
      }
    }
    if (s === 7) { this.envStep(this.c1); this.envStep(this.c2); this.envStep(this.c4); }
  }
  tick(dots) {
    this.fsCnt += dots;
    while (this.fsCnt >= 8192) { this.fsCnt -= 8192; if (this.on) this.frameStep(); }
    this.smpCnt += dots;
    const dps = this.dps;
    while (this.smpCnt >= dps) { this.smpCnt -= dps; this.sample(dps); }
  }
  sample(d) {
    let l = 0, r = 0;
    if (this.on) {
      const c1 = this.c1, c2 = this.c2, c3 = this.c3, c4 = this.c4;
      let o1 = 0, o2 = 0, o3 = 0, o4 = 0, per;
      if (c1.en) { per = (2048 - c1.freq) * 4; c1.timer -= d; while (c1.timer <= 0) { c1.timer += per; c1.pos = (c1.pos + 1) & 7; } o1 = ((DUTY[c1.duty] >> (7 - c1.pos)) & 1) ? c1.vol : 0; }
      if (c2.en) { per = (2048 - c2.freq) * 4; c2.timer -= d; while (c2.timer <= 0) { c2.timer += per; c2.pos = (c2.pos + 1) & 7; } o2 = ((DUTY[c2.duty] >> (7 - c2.pos)) & 1) ? c2.vol : 0; }
      if (c3.en) {
        per = (2048 - c3.freq) * 2; c3.timer -= d; while (c3.timer <= 0) { c3.timer += per; c3.pos = (c3.pos + 1) & 31; }
        const b = this.wave[c3.pos >> 1]; o3 = ((c3.pos & 1) ? (b & 0x0F) : (b >> 4)) >> WAVE_SHIFT[c3.volCode];
      }
      if (c4.en) {
        if (c4.nshift < 14) {
          per = NOISE_DIV[c4.ndiv] << c4.nshift; c4.timer -= d;
          while (c4.timer <= 0) {
            c4.timer += per;
            const x = (c4.lfsr ^ (c4.lfsr >> 1)) & 1;
            c4.lfsr = (c4.lfsr >> 1) | (x << 14);
            if (c4.width7) c4.lfsr = (c4.lfsr & ~0x40) | (x << 6);
          }
        }
        o4 = (c4.lfsr & 1) ? 0 : c4.vol;
      }
      const m = this.nr51;
      if (m & 0x10) l += o1; if (m & 0x20) l += o2; if (m & 0x40) l += o3; if (m & 0x80) l += o4;
      if (m & 0x01) r += o1; if (m & 0x02) r += o2; if (m & 0x04) r += o3; if (m & 0x08) r += o4;
      l = l / 60 * ((((this.nr50 >> 4) & 7) + 1) / 8);
      r = r / 60 * (((this.nr50 & 7) + 1) / 8);
    }
    let ol = l - this.capL; this.capL = l - ol * this.hpf;
    let or = r - this.capR; this.capR = r - or * this.hpf;
    const nw = (this.wpos + 1) % this.bufSize;
    if (nw === this.rpos) return; // buffer pieno
    this.bufL[this.wpos] = ol; this.bufR[this.wpos] = or; this.wpos = nw;
  }
  available() { return (this.wpos - this.rpos + this.bufSize) % this.bufSize; }
}

// ---------- Timer ----------
const TAC_SHIFT = [10, 4, 6, 8];
class Timer {
  constructor(gb) { this.gb = gb; this.reset(); }
  reset() { this.div = 0xABCC; this.tima = 0; this.tma = 0; this.tac = 0; }
  tick(c) {
    const old = this.div, nw = old + c;
    this.div = nw & 0xFFFF;
    if (this.tac & 4) {
      const sh = TAC_SHIFT[this.tac & 3];
      let n = (nw >> sh) - (old >> sh);
      while (n-- > 0) {
        if (++this.tima > 0xFF) { this.tima = this.tma; this.gb.iflag |= 4; }
      }
    }
  }
}

// ---------- Snapshot generico per i salvataggi di stato ----------
function snap(o, skip) {
  const out = {};
  for (const k of Object.keys(o)) {
    if (skip && skip.indexOf(k) >= 0) continue;
    const v = o[k];
    const t = typeof v;
    if (t === 'number' || t === 'boolean' || t === 'string' || v === null) out[k] = v;
    else if (ArrayBuffer.isView(v)) out[k] = v.slice();
    else if (Array.isArray(v)) out[k] = v.slice();
    else if (t === 'object' && v.constructor === Object) out[k] = snap(v);
  }
  return out;
}
function restore(o, s) {
  for (const k of Object.keys(s)) {
    const v = s[k], cur = o[k];
    if (ArrayBuffer.isView(cur) && ArrayBuffer.isView(v) && cur.length === v.length) cur.set(v);
    else if (ArrayBuffer.isView(v)) o[k] = v.slice();
    else if (cur && typeof cur === 'object' && !ArrayBuffer.isView(cur) && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v)) restore(cur, v);
    else o[k] = Array.isArray(v) ? v.slice() : v;
  }
}

// ---------- Sistema ----------
class GameBoy {
  constructor() {
    this.cgb = false;
    this.cpu = new CPU(this); this.ppu = new PPU(this); this.apu = new APU(this); this.timer = new Timer(this);
    this.vram = new Uint8Array(0x4000); this.wram = new Uint8Array(0x8000); this.oam = new Uint8Array(0xA0); this.hram = new Uint8Array(0x7F);
    this.keys = 0; this.cart = null;
  }
  load(data, opts) {
    opts = opts || {};
    this.cart = new Cartridge(data);
    this.cgb = !opts.forceDmg && !!(this.cart.cgbFlag & 0x80);
    this.reset();
  }
  reset() {
    this.vram.fill(0); this.wram.fill(0); this.oam.fill(0); this.hram.fill(0);
    this.ie = 0; this.iflag = 0x01; this.joySel = 0x30; this.sb = 0; this.sc = 0; this.serialCnt = 0;
    this.vbank = 0; this.wbank = 1; this.doubleSpeed = false; this.key1 = 0; this.dmaReg = 0xFF;
    this.hdmaSrc = 0; this.hdmaDst = 0; this.hdmaLen = 0x7F; this.hdmaActive = false;
    this.cart.reset();
    this.cpu.reset(this.cgb); this.ppu.reset(); this.apu.reset(); this.timer.reset();
    this.frames = 0;
  }
  stop() {
    if (this.cgb && (this.key1 & 1)) { this.doubleSpeed = !this.doubleSpeed; this.key1 = 0; }
    this.timer.div = 0;
  }
  setKeys(mask) {
    if (mask & ~this.keys) this.iflag |= 0x10;
    this.keys = mask;
  }
  rb(a) {
    if (a < 0x8000) return this.cart.readRom(a);
    if (a < 0xA000) return this.vram[(this.vbank << 13) + a - 0x8000];
    if (a < 0xC000) return this.cart.readRam(a);
    if (a < 0xD000) return this.wram[a - 0xC000];
    if (a < 0xE000) return this.wram[(this.wbank << 12) + a - 0xD000];
    if (a < 0xFE00) return this.rb(a - 0x2000);
    if (a < 0xFEA0) return this.oam[a - 0xFE00];
    if (a < 0xFF00) return 0xFF;
    if (a < 0xFF80) return this.readIO(a);
    if (a < 0xFFFF) return this.hram[a - 0xFF80];
    return this.ie;
  }
  wb(a, v) {
    if (a < 0x8000) { this.cart.writeRom(a, v); return; }
    if (a < 0xA000) { this.vram[(this.vbank << 13) + a - 0x8000] = v; return; }
    if (a < 0xC000) { this.cart.writeRam(a, v); return; }
    if (a < 0xD000) { this.wram[a - 0xC000] = v; return; }
    if (a < 0xE000) { this.wram[(this.wbank << 12) + a - 0xD000] = v; return; }
    if (a < 0xFE00) { this.wb(a - 0x2000, v); return; }
    if (a < 0xFEA0) { this.oam[a - 0xFE00] = v; return; }
    if (a < 0xFF00) return;
    if (a < 0xFF80) { this.writeIO(a, v); return; }
    if (a < 0xFFFF) { this.hram[a - 0xFF80] = v; return; }
    this.ie = v;
  }
  readIO(a) {
    if (a >= 0xFF10 && a < 0xFF40) return this.apu.read(a);
    if (a >= 0xFF40 && a <= 0xFF4B && a !== 0xFF46) return this.ppu.read(a);
    if (a >= 0xFF68 && a <= 0xFF6B) return this.ppu.read(a);
    switch (a) {
      case 0xFF00: {
        let low = 0x0F;
        if (!(this.joySel & 0x10)) low &= ~(this.keys & 0x0F);
        if (!(this.joySel & 0x20)) low &= ~((this.keys >> 4) & 0x0F);
        return 0xC0 | this.joySel | low;
      }
      case 0xFF01: return this.sb;
      case 0xFF02: return this.sc | (this.cgb ? 0x7C : 0x7E);
      case 0xFF04: return this.timer.div >> 8;
      case 0xFF05: return this.timer.tima;
      case 0xFF06: return this.timer.tma;
      case 0xFF07: return this.timer.tac | 0xF8;
      case 0xFF0F: return this.iflag | 0xE0;
      case 0xFF46: return this.dmaReg;
      case 0xFF4D: return this.cgb ? ((this.doubleSpeed ? 0x80 : 0) | 0x7E | (this.key1 & 1)) : 0xFF;
      case 0xFF4F: return this.cgb ? (0xFE | this.vbank) : 0xFF;
      case 0xFF55: return this.cgb ? (this.hdmaActive ? this.hdmaLen : (0x80 | this.hdmaLen)) : 0xFF;
      case 0xFF70: return this.cgb ? (0xF8 | this.wbank) : 0xFF;
    }
    return 0xFF;
  }
  writeIO(a, v) {
    if (a >= 0xFF10 && a < 0xFF40) { this.apu.write(a, v); return; }
    if (a >= 0xFF40 && a <= 0xFF4B && a !== 0xFF46) { this.ppu.write(a, v); return; }
    if (a >= 0xFF68 && a <= 0xFF6B) { if (this.cgb) this.ppu.write(a, v); return; }
    switch (a) {
      case 0xFF00: this.joySel = v & 0x30; break;
      case 0xFF01: this.sb = v; break;
      case 0xFF02: this.sc = v & 0x83; if ((v & 0x81) === 0x81) this.serialCnt = 4096; break;
      case 0xFF04: this.timer.div = 0; break;
      case 0xFF05: this.timer.tima = v; break;
      case 0xFF06: this.timer.tma = v; break;
      case 0xFF07: this.timer.tac = v & 7; break;
      case 0xFF0F: this.iflag = v & 0x1F; break;
      case 0xFF46: {
        this.dmaReg = v; const src = v << 8;
        for (let i = 0; i < 0xA0; i++) this.oam[i] = this.rb(src + i);
        break;
      }
      case 0xFF4D: if (this.cgb) this.key1 = v & 1; break;
      case 0xFF4F: if (this.cgb) this.vbank = v & 1; break;
      case 0xFF51: this.hdmaSrc = (this.hdmaSrc & 0x00FF) | (v << 8); break;
      case 0xFF52: this.hdmaSrc = (this.hdmaSrc & 0xFF00) | (v & 0xF0); break;
      case 0xFF53: this.hdmaDst = (this.hdmaDst & 0x00FF) | ((v & 0x1F) << 8); break;
      case 0xFF54: this.hdmaDst = (this.hdmaDst & 0xFF00) | (v & 0xF0); break;
      case 0xFF55:
        if (!this.cgb) break;
        if (this.hdmaActive && !(v & 0x80)) { this.hdmaActive = false; break; }
        this.hdmaLen = v & 0x7F;
        if (v & 0x80) {
          this.hdmaActive = true;
        } else {
          for (let n = this.hdmaLen + 1; n > 0; n--) this.hdmaBlock();
          this.hdmaLen = 0x7F; this.hdmaActive = false;
        }
        break;
      case 0xFF70: if (this.cgb) this.wbank = (v & 7) || 1; break;
    }
  }
  hdmaBlock() {
    for (let i = 0; i < 16; i++) {
      this.vram[(this.vbank << 13) + ((this.hdmaDst + i) & 0x1FFF)] = this.rb((this.hdmaSrc + i) & 0xFFFF);
    }
    this.hdmaSrc = (this.hdmaSrc + 16) & 0xFFFF;
    this.hdmaDst = (this.hdmaDst + 16) & 0x1FFF;
  }
  hblankDma() {
    if (!this.hdmaActive) return;
    this.hdmaBlock();
    if (this.hdmaLen === 0) { this.hdmaLen = 0x7F; this.hdmaActive = false; }
    else this.hdmaLen--;
  }
  runFrame() {
    const cpu = this.cpu, ppu = this.ppu, apu = this.apu, timer = this.timer;
    ppu.frameReady = false;
    let guard = 0;
    while (!ppu.frameReady && guard++ < 150000) {
      const c = cpu.step();
      timer.tick(c);
      const d = this.doubleSpeed ? (c >> 1) : c;
      ppu.tick(d); apu.tick(d);
      if (this.serialCnt > 0) { this.serialCnt -= d; if (this.serialCnt <= 0) { this.sb = 0xFF; this.sc &= 0x7F; this.iflag |= 8; } }
    }
    this.frames++;
  }
  saveState() {
    return {
      v: 1, cgb: this.cgb,
      sys: snap(this, ['cart', 'cpu', 'ppu', 'apu', 'timer']),
      cpu: snap(this.cpu), ppu: snap(this.ppu, ['fb8', 'shades', 'bgci', 'bgpr', 'taken', 'sprBuf']),
      apu: snap(this.apu, ['bufL', 'bufR', 'wpos', 'rpos', 'sampleRate', 'dps', 'hpf', 'bufSize']),
      timer: snap(this.timer), cart: snap(this.cart, ['rom'])
    };
  }
  loadState(s) {
    if (!s || s.v !== 1) throw new Error('Stato non valido');
    this.cgb = s.cgb;
    restore(this, s.sys); restore(this.cpu, s.cpu); restore(this.ppu, s.ppu);
    restore(this.apu, s.apu); restore(this.timer, s.timer); restore(this.cart, s.cart);
    this.cart.update();
  }
}

const api = { GameBoy, Cartridge, PPU };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.NovaGB = api;
})(typeof window !== 'undefined' ? window : this);
