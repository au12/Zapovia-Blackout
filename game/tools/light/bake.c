/* Bakes the landing's bounce light: a small path tracer over boxes. Numbers follow src/layout.ts.
   gcc -O3 -march=native -ffast-math bake.c -o /tmp/bake -lm && /tmp/bake <outdir> <samples> <first group> <last group>
   Groups: 0 bulb (bounces only), 1 window and stairs, 2..4 flats 11, 12, 13 with the door open, 5..7 the glass over their doors.
   Writes lm<g>.f32 (wall atlas, RGB: what a white wall shows, per candela) and vol<g>.f32 (probes, 6 floats). ao.f32 with group 0. Then pack.py. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } V;
static V v(float x, float y, float z) { V r = {x, y, z}; return r; }
static V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static V mul(V a, float k) { return v(a.x * k, a.y * k, a.z * k); }
static V had(V a, V b) { return v(a.x * b.x, a.y * b.y, a.z * b.z); }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V norm(V a) { return mul(a, 1 / sqrtf(dot(a, a))); }
static unsigned long long s0 = 88172645463325252ull;
static float rnd(void) { s0 ^= s0 << 13; s0 ^= s0 >> 7; s0 ^= s0 << 17; return (float)((s0 >> 40) * (1.0 / 16777216.0)); }
#define MAXB 256
static float bx0[MAXB], bx1[MAXB], by0[MAXB], by1[MAXB], bz0[MAXB], bz1[MAXB]; static int bm[MAXB], nb;
enum { SHELL, CEIL, FLOOR, WOOD, IRON, GREEN, PAPER1, PAPER2, PAPER3, DOOR, CONC, RUST, WHITE };
static void box(float x0, float x1, float y0, float y1, float z0, float z1, int m) { bx0[nb] = x0; bx1[nb] = x1; by0[nb] = y0; by1[nb] = y1; bz0[nb] = z0; bz1[nb] = z1; bm[nb++] = m; }
static V albedo(int m, V p) {
  switch (m) {
    case SHELL: return p.y < 1.5f ? v(.13f, .33f, .28f) : v(.52f, .49f, .42f);
    case CEIL: return v(.55f, .53f, .47f); case FLOOR: return v(.30f, .27f, .22f); case WOOD: return v(.17f, .09f, .05f); case IRON: return v(.1f, .1f, .1f);
    case GREEN: return v(.2f, .25f, .17f); case PAPER1: return v(.5f, .3f, .15f); case PAPER2: return v(.25f, .32f, .14f); case PAPER3: return v(.45f, .18f, .24f);
    case DOOR: return v(.2f, .07f, .05f); case CONC: return v(.4f, .38f, .34f); case RUST: return v(.25f, .12f, .07f); default: return v(.6f, .58f, .52f);
  }
}
#define H 2.8f
#define X0 -3.5f
#define X1 3.5f
#define Z0 -2.3f
#define Z1 2.3f
#define T .12f
/* the window over the tool stand */
#define WZ0 -1.5f
#define WZ1 -.5f
#define WY0 1.34f
#define WY1 2.42f
static void seg(int ax, float t0, float t1, float p, float q, float lo, float hi) { if (q - p < .001f || hi - lo < .001f) return; if (ax == 0) box(p, q, lo, hi, t0, t1, SHELL); else box(t0, t1, lo, hi, p, q, SHELL); }
/* a wall along x (ax 0) or z (ax 2), thickness toward `dir`; holes: from, to, bottom, top */
static void wall(int ax, float at, float dir, float a, float b, int nh, float h[][4]) {
  float t0 = dir > 0 ? at : at - T, t1 = dir > 0 ? at + T : at, p = a;
  for (int i = 0; i < nh; i++) { seg(ax, t0, t1, p, h[i][0], 0, H); seg(ax, t0, t1, h[i][0], h[i][1], 0, h[i][2]); seg(ax, t0, t1, h[i][0], h[i][1], h[i][3], H); p = h[i][1]; }
  seg(ax, t0, t1, p, b, 0, H);
}
static void vestibule(int k) {
  int m = PAPER1 + k - 1; float d = 1.92f;
  if (k < 3) { float c = k == 1 ? -2.3f : 2.3f, z = Z0 - T; box(c - .7f - T, c - .7f, 0, H, z - d, z, m); box(c + .7f, c + .7f + T, 0, H, z - d, z, m); box(c - .8f, c + .8f, 0, H, z - d - T, z - d, m); box(c - .8f, c + .8f, -.2f, .001f, z - d, Z0, WOOD); box(c - .8f, c + .8f, H, H + .2f, z - d, Z0, CEIL); }
  else { float c = .6f, x = X0 - T; box(x - d, x, 0, H, c - .7f - T, c - .7f, m); box(x - d, x, 0, H, c + .7f, c + .7f + T, m); box(x - d - T, x - d, 0, H, c - .8f, c + .8f, m); box(x - d, X0, -.2f, .001f, c - .8f, c + .8f, WOOD); box(x - d, X0, H, H + .2f, c - .8f, c + .8f, CEIL); }
}
static void leaf(int k, int open) { /* closed leaves fill their hole, open ones lie along the vestibule's side */
  float h = 2.05f; if (k == 4) { box(X1, X1 + .05f, 0, h, .15f, 1.05f, DOOR); return; } if (k == 5) { box(-1.65f, -.75f, 0, h, Z1, Z1 + .05f, DOOR); return; }
  if (k < 3) { float c = k == 1 ? -2.3f : 2.3f; if (open) box(c - .45f, c - .40f, 0, h, Z0 - .92f, Z0 - .03f, DOOR); else box(c - .45f, c + .45f, 0, h, Z0 - .06f, Z0 - .01f, DOOR); }
  else if (open) box(X0 - .92f, X0 - .03f, 0, h, 1.0f, 1.05f, DOOR); else box(X0 - .06f, X0 - .01f, 0, h, .15f, 1.05f, DOOR);
}
static void scene(int open) {
  nb = 0;
  box(X0 - 2.4f, X1 + .3f, -.3f, 0, Z0 - 2.4f, 2.5f, FLOOR); box(X0 - .2f, X1 + .2f, H, H + .2f, Z0 - .2f, 6.1f, CEIL);
  float n[2][4] = {{-2.75f, -1.85f, 0, 2.05f}, {1.85f, 2.75f, 0, 2.05f}}, w[2][4] = {{WZ0, WZ1, WY0, WY1}, {.15f, 1.05f, 0, 2.05f}}, e[1][4] = {{.15f, 1.05f, 0, 2.05f}}, s[2][4] = {{-1.65f, -.75f, 0, 2.05f}, {1.25f, 2.55f, 0, 2.4f}};
  wall(0, Z0, -1, X0 - T, X1 + T, 2, n); wall(2, X0, -1, Z0, Z1, 2, w); wall(2, X1, 1, Z0, Z1, 1, e); wall(0, Z1, 1, X0 - T, X1 + T, 2, s);
  if (open) vestibule(open); for (int k = 1; k <= 5; k++) leaf(k, k == open);
  /* stairwell */
  box(1.13f, 1.25f, -1.6f, H, 2.42f, 6.1f, SHELL); box(2.55f, 2.67f, -1.6f, H, 2.42f, 6.1f, SHELL); box(1.1f, 2.7f, -1.6f, H, 6.0f, 6.1f, SHELL); box(1.1f, 2.7f, -1.6f, -1.36f, 4.6f, 6.1f, CONC);
  for (int i = 0; i < 8; i++) box(1.25f, 2.55f, -(i + 1) * .17f - .3f, -(i + 1) * .17f, 2.5f + i * .3f, 2.5f + (i + 1) * .3f, CONC);
  /* furniture */
  for (int k = -1; k <= 1; k += 2) { float c = 3.2f * k; box(c - .22f, c + .22f, .8f, .92f, -1.7f, -.3f, WOOD); box(c - .19f, c + .19f, .24f, .265f, -1.66f, -.34f, WOOD); for (int a = -1; a <= 1; a += 2) for (int b = -1; b <= 1; b += 2) box(c + a * .185f - .025f, c + a * .185f + .025f, 0, .8f, -1 + b * .665f - .025f, -1 + b * .665f + .025f, WOOD); box(3.1f * k - .3f, 3.1f * k + .3f, 1.0f, 1.04f, -2.28f, -1.96f, WOOD); }
  box(-.55f, .55f, .95f, 1.85f, Z0, Z0 + .16f, GREEN); box(-.5f, .5f, 1.9f, 2.2f, Z0, Z0 + .1f, WOOD);
  box(.915f, .985f, 0, H, Z0 + .01f, Z0 + .08f, RUST); box(3.41f, 3.47f, 0, H, 1.52f, 1.58f, RUST); box(3.42f, 3.46f, 0, H, 1.66f, 1.7f, RUST);
  for (int i = 0; i < 9; i++) box(X0 + .06f, X0 + .18f, .12f, .72f, 1.32f + i * .085f, 1.38f + i * .085f, WHITE);
  box(X0, X0 + .16f, 1.3f, 1.34f, WZ0 - .06f, WZ1 + .06f, WHITE); box(X0 - .07f, X0 - .04f, WY0, WY1, -1.02f, -.98f, WHITE); box(X0 - .07f, X0 - .04f, 2.02f, 2.06f, WZ0, WZ1, WHITE);
  box(3.36f, X1, 1.42f, 1.95f, -1.5f, -.55f, GREEN);
  for (int k = 0; k < 2; k++) { float c = k ? 2.3f : -2.3f; box(c - .53f, c - .45f, 0, 2.5f, Z0, Z0 + .05f, WOOD); box(c + .45f, c + .53f, 0, 2.5f, Z0, Z0 + .05f, WOOD); }
}
/* nearest box */
static int hit(V o, V d, float *tm, V *n) {
  float ix = 1 / (fabsf(d.x) < 1e-7f ? 1e-7f : d.x), iy = 1 / (fabsf(d.y) < 1e-7f ? 1e-7f : d.y), iz = 1 / (fabsf(d.z) < 1e-7f ? 1e-7f : d.z), T0[MAXB]; int N = nb;
  for (int i = 0; i < N; i++) {
    float a = (bx0[i] - o.x) * ix, b = (bx1[i] - o.x) * ix, c = (by0[i] - o.y) * iy, e = (by1[i] - o.y) * iy, f = (bz0[i] - o.z) * iz, g = (bz1[i] - o.z) * iz;
    float lo = fmaxf(fmaxf(fminf(a, b), fminf(c, e)), fminf(f, g)), hi = fminf(fminf(fmaxf(a, b), fmaxf(c, e)), fmaxf(f, g));
    T0[i] = (hi >= lo && hi > 1e-4f) ? fmaxf(lo, 0) : 1e9f; /* a start inside a box is dark */
  }
  int best = -1; float t = *tm; for (int i = 0; i < N; i++) if (T0[i] < t) { t = T0[i]; best = i; } if (best < 0) return -1; *tm = t;
  if (n) { V p = add(o, mul(d, t)); float e[6] = {fabsf(p.x - bx0[best]), fabsf(p.x - bx1[best]), fabsf(p.y - by0[best]), fabsf(p.y - by1[best]), fabsf(p.z - bz0[best]), fabsf(p.z - bz1[best])}; int k = 0; for (int i = 1; i < 6; i++) if (e[i] < e[k]) k = i; *n = v(k == 0 ? -1 : k == 1, k == 2 ? -1 : k == 3, k == 4 ? -1 : k == 5); }
  return best;
}
static int blocked(V a, V b) { V d = add(b, mul(a, -1)); float l = sqrtf(dot(d, d)), t = l - 2e-3f; return hit(a, mul(d, 1 / l), &t, 0) >= 0; }
static V cosdir(V n) { float a = 6.2831853f * rnd(), r = sqrtf(rnd()), z = sqrtf(fmaxf(0, 1 - r * r)); V t = fabsf(n.y) > .9f ? v(1, 0, 0) : v(0, 1, 0), b = norm(v(t.y * n.z - t.z * n.y, t.z * n.x - t.x * n.z, t.x * n.y - t.y * n.x)), c = v(n.y * b.z - n.z * b.y, n.z * b.x - n.x * b.z, n.x * b.y - n.y * b.x); return add(add(mul(b, r * cosf(a)), mul(c, r * sinf(a))), mul(n, z)); }
static V ball(void) { V p; do p = v(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); while (dot(p, p) > 1); return p; }
static int group;
static V lampPos(void) { return group == 0 ? v(.35f, 2.32f, .25f) : group == 2 ? v(-2.3f, 2.2f, -3.4f) : group == 3 ? v(2.3f, 2.2f, -3.4f) : v(-4.6f, 2.2f, .6f); }
/* light straight from the group's lamps, as what a white wall shows */
static V direct(V p, V n) {
  V q = add(p, mul(n, 1e-3f)), out = v(0, 0, 0);
  if (group == 0 || (group >= 2 && group <= 4)) { V l = add(lampPos(), mul(ball(), .07f)), d = add(l, mul(q, -1)); float r2 = dot(d, d), c = dot(d, n) / sqrtf(r2); if (c > 0 && !blocked(q, l)) { float k = c / fmaxf(r2, .02f) / 3.14159f; out = v(k, k, k); } return out; }
  if (group == 1) { /* the moon through the window, and a cold tube down the stairs */
    V m = norm(add(norm(v(-2.45f, 1.85f, -1.05f)), mul(ball(), .02f))); float c = dot(m, n);
    if (c > 0 && q.x > X0) { float t = 1e8f; if (hit(q, m, &t, 0) < 0) { V w = add(q, mul(m, (X0 - q.x) / m.x)); if (w.y > WY0 && w.y < WY1 && w.z > WZ0 && w.z < WZ1) out = mul(v(.5f, .72f, 1.f), c * 1.5f); } }
    V l = v(1.5f + rnd() * .8f, .6f, 5.9f), d = add(l, mul(q, -1)); float r2 = dot(d, d), k = dot(d, n) / sqrtf(r2), e = d.z / sqrtf(r2); if (k > 0 && e > 0 && !blocked(q, l)) out = add(out, mul(v(.62f, .95f, .85f), k * e / fmaxf(r2, .05f) * .55f));
    return out;
  }
  int k = group - 5; V l, nn; if (k < 2) { l = v((k ? 2.3f : -2.3f) + (rnd() - .5f) * .86f, 2.13f + rnd() * .28f, Z0 + .02f); nn = v(0, 0, 1); } else { l = v(X0 + .02f, 2.13f + rnd() * .28f, .6f + (rnd() - .5f) * .86f); nn = v(1, 0, 0); }
  V d = add(l, mul(q, -1)); float r2 = dot(d, d), r = sqrtf(r2), c = dot(d, n) / r, e = -dot(d, nn) / r; if (c > 0 && e > 0 && r > .02f && !blocked(q, l)) { float a = c * e * .24f / fmaxf(r2, .01f) / 3.14159f; out = v(a, a, a); } return out;
}
/* light coming along a ray */
static V radiance(V o, V d) {
  V sum = v(0, 0, 0), w = v(1, 1, 1);
  for (int b = 0; b < 6; b++) {
    float t = 1e8f; V n; int i = hit(o, d, &t, &n);
    if (i < 0) { if (group == 1 && d.x < 0 && o.x > X0) { V p = add(o, mul(d, (X0 - o.x) / d.x)); if (p.y > WY0 && p.y < WY1 && p.z > WZ0 && p.z < WZ1) sum = add(sum, had(w, v(.10f, .15f, .24f))); } break; }
    if (t <= 0) break;
    V p = add(o, mul(d, t)); w = had(w, albedo(bm[i], p)); sum = add(sum, had(w, direct(p, n)));
    float k = fmaxf(w.x, fmaxf(w.y, w.z)); if (b > 1) { if (rnd() > k) break; w = mul(w, 1 / k); } o = add(p, mul(n, 1e-3f)); d = cosdir(n);
  }
  return sum;
}
/* the wall atlas: PX texels a meter; corner, size, origin, axes, normal */
#define PX 48
#define AW 576
#define AH 756
typedef struct { int x, y, w, h; V o, u, t, n; } Face;
int main(int c, char **a) {
  const char *dir = c > 1 ? a[1] : "."; int spp = c > 2 ? atoi(a[2]) : 64, from = c > 3 ? atoi(a[3]) : 0, to = c > 4 ? atoi(a[4]) : 7; char f[512];
  Face F[6] = { /* floor, ceiling, north, south, west, east */
    {4, 4, 336, 230, {X0, 0, 2.5f}, {1, 0, 0}, {0, 0, -1}, {0, 1, 0}}, {4, 240, 336, 221, {X0, H, Z0}, {1, 0, 0}, {0, 0, 1}, {0, -1, 0}},
    {4, 467, 336, 134, {X0, 0, Z0}, {1, 0, 0}, {0, 1, 0}, {0, 0, 1}}, {4, 607, 336, 134, {X1, 0, Z1}, {-1, 0, 0}, {0, 1, 0}, {0, 0, -1}},
    {346, 4, 221, 134, {X0, 0, Z1}, {0, 0, -1}, {0, 1, 0}, {1, 0, 0}}, {346, 144, 221, 134, {X1, 0, Z0}, {0, 0, 1}, {0, 1, 0}, {-1, 0, 0}} };
  for (group = from; group <= to; group++) {
    s0 = 88172645463325252ull + group * 7919; scene(group >= 2 && group <= 4 ? group - 1 : 0); fprintf(stderr, "group %d, %d boxes\n", group, nb);
    float *out = calloc(AW * AH * 3, 4), *ao = group ? 0 : calloc(AW * AH, 4); FILE *o;
    for (int k = 0; k < 6; k++) for (int j = 0; j < F[k].h; j++) for (int i = 0; i < F[k].w; i++) {
      V sum = v(0, 0, 0); float open = 0;
      for (int s = 0; s < spp; s++) {
        V p = add(add(F[k].o, add(mul(F[k].u, (i + rnd()) / PX), mul(F[k].t, (j + rnd()) / PX))), mul(F[k].n, 2e-3f)), d = cosdir(F[k].n);
        if (group) sum = add(sum, direct(p, F[k].n)); sum = add(sum, radiance(p, d)); if (ao) { float t = .7f; open += hit(p, d, &t, 0) < 0 ? 1 : t / .7f; }
      }
      int at = (F[k].y + j) * AW + F[k].x + i; out[at * 3] = sum.x / spp; out[at * 3 + 1] = sum.y / spp; out[at * 3 + 2] = sum.z / spp; if (ao) ao[at] = open / spp;
    }
    sprintf(f, "%s/lm%d.f32", dir, group); o = fopen(f, "wb"); fwrite(out, 4, AW * AH * 3, o); fclose(o); free(out);
    if (ao) { sprintf(f, "%s/ao.f32", dir); o = fopen(f, "wb"); fwrite(ao, 4, AW * AH, o); fclose(o); free(ao); }
    /* probes: a 0.25 m grid from (-5.75, -1.45, -4.25) */
    int nx = 38, ny = 18, nz = 42, N = nx * ny * nz, vs = spp * 3; float *vol = calloc(N * 6, 4); char *bad = calloc(N, 1);
    for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) {
      int at = (z * ny + y) * nx + x; V p = v(-5.75f + x * .25f, -1.45f + y * .25f, -4.25f + z * .25f); float *q = vol + at * 6;
      for (int i = 0; i < nb; i++) if (p.x > bx0[i] && p.x < bx1[i] && p.y > by0[i] && p.y < by1[i] && p.z > bz0[i] && p.z < bz1[i]) bad[at] = 1;
      if (bad[at]) continue;
      for (int s = 0; s < vs; s++) {
        V d; float l; do { d = ball(); l = dot(d, d); } while (l < .01f); d = mul(d, 1 / sqrtf(l)); V r = radiance(p, d);
        float L = r.x * .3f + r.y * .59f + r.z * .11f;
        if (group) { V e = direct(p, d); r = add(r, e); L += 1.5f * (e.x * .3f + e.y * .59f + e.z * .11f); } /* the lamps: the mean over all n of S max(0, n.l) is S/4, as it should be; the direction needs half as much again */
        q[0] += r.x; q[1] += r.y; q[2] += r.z; q[3] += 2 * L * d.x; q[4] += 2 * L * d.y; q[5] += 2 * L * d.z;
      }
      for (int k = 0; k < 6; k++) q[k] /= vs;
    }
    /* probes inside walls copy their neighbors */
    for (int pass = 0; pass < 3; pass++) { char *b2 = malloc(N); memcpy(b2, bad, N); for (int z = 0; z < nz; z++) for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) { int at = (z * ny + y) * nx + x; if (!bad[at]) continue; float s[6] = {0}; int n = 0; for (int d = 0; d < 6; d++) { int X = x + (d == 0) - (d == 1), Y = y + (d == 2) - (d == 3), Z = z + (d == 4) - (d == 5); if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; int b = (Z * ny + Y) * nx + X; if (!bad[b]) { n++; for (int k = 0; k < 6; k++) s[k] += vol[b * 6 + k]; } } if (n) { for (int k = 0; k < 6; k++) vol[at * 6 + k] = s[k] / n; b2[at] = 0; } } memcpy(bad, b2, N); free(b2); }
    sprintf(f, "%s/vol%d.f32", dir, group); o = fopen(f, "wb"); fwrite(vol, 4, N * 6, o); fclose(o); free(vol); free(bad);
  }
  return 0;
}
