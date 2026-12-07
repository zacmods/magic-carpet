// The flight model, ported from the Java mod's CarpetPhysics. Units are blocks per tick (20 ticks = 1 second).
//
// - Forward is the throttle: speed builds from a crawl to MAX_SPEED (30 blocks/s) over about 6-7 s.
// - Letting go coasts: speed fades by about half every 9 s.
// - Back is the brake: a full stop from top speed in about 1.3 s; keep holding to drift backwards.
// - The carpet turns toward where the pilot looks, but its heading lags. Sharp turns cost a lot of speed,
//   gentle curves very little (the loss grows with the square of the turn rate).
// - Diving gains speed (up to DIVE_MAX_SPEED), climbing costs some.
// - Up/down move straight up/down and take over from the look direction: while either is held the carpet
//   flies level wherever you look. Strafing only works at low speed.

export const MAX_SPEED = 1.5;
export const DIVE_MAX_SPEED = 1.9;
export const REVERSE_SPEED = 0.15;
export const FRAYED_MAX_SPEED = 0.25;
export const CRASH_SPEED = 0.45;

const THROTTLE_BASE = 0.006;
const THROTTLE_LOW_SPEED_BONUS = 0.014;
const COAST_FACTOR = 0.9965;
const COAST_LINEAR = 0.001;
const BRAKE = 0.06;
const REVERSE_ACCEL = 0.01;
const OVERSPEED_DRAG = 0.02;
const DIVE_GAIN = 0.022;
const CLIMB_COST = 0.012;
// Faster than the Java mod (20 / 4.5 degrees a tick): on Bedrock the server steers the carpet, so a slow turn
// lagged visibly behind the camera. The loss is scaled down to match, so a 90-degree turn at top speed still
// costs about a third of your speed, as on Java.
const TURN_RATE_SLOW = (40.0 * Math.PI) / 180;
const TURN_RATE_FAST = (12.0 * Math.PI) / 180;
const TURN_LOSS = 1.3;
const STRAFE_MAX = 0.15;
const LIFT_MAX = 0.32;
const FRAYED_SINK = 0.08;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (t, a, b) => a + (b - a) * t;

export class CarpetPhysics {
	constructor() {
		/** Signed speed along the heading. Negative means drifting backwards. */
		this.speed = 0;
		this.hx = 0;
		this.hy = 0;
		this.hz = 1;
		this.strafe = 0;
		this.lift = 0;
		this.vx = 0;
		this.vy = 0;
		this.vz = 0;
	}

	reset(lx, ly, lz) {
		this.speed = 0;
		this.strafe = 0;
		this.lift = 0;
		this.vx = this.vy = this.vz = 0;
		this.setHeading(lx, ly, lz);
	}

	setHeading(x, y, z) {
		const len = Math.sqrt(x * x + y * y + z * z);
		if (len < 1e-6) {
			this.hx = 0;
			this.hy = 0;
			this.hz = 1;
		} else {
			this.hx = x / len;
			this.hy = y / len;
			this.hz = z / len;
		}
	}

	/**
	 * Advances one tick.
	 * @param {{forward:boolean, back:boolean, left:boolean, right:boolean, up:boolean, down:boolean, stopping:boolean}} keys
	 *   stopping: the pilot is holding Sneak to get off; ignore the other keys and glide to a stop.
	 * @param {{x:number,y:number,z:number}} look the pilot's look direction
	 * @param {boolean} frayed worn out: slow, and it can only sink
	 * @param {boolean} airborne false while resting on the ground
	 */
	step(keys, look, frayed, airborne) {
		const { forward, back, left, right, up, down, stopping } = keys;
		if (stopping) {
			this.speed *= 0.7;
			this.strafe *= 0.6;
			this.lift *= 0.6;
			if (Math.abs(this.speed) < 0.01) this.speed = 0;
			if (Math.abs(this.strafe) < 0.005) this.strafe = 0;
			if (Math.abs(this.lift) < 0.005) this.lift = 0;
			this.vx = this.hx * this.speed;
			this.vy = this.hy * this.speed + this.lift;
			this.vz = this.hz * this.speed;
			return;
		}

		// --- Steering: turn the heading toward the look direction, limited by speed. ---
		let lx = look.x;
		let ly = look.y;
		let lz = look.z;
		const llen = Math.sqrt(lx * lx + ly * ly + lz * lz);
		if (llen > 1e-6) {
			lx /= llen;
			ly /= llen;
			lz /= llen;
			if (up || down) {
				let hlen = Math.sqrt(lx * lx + lz * lz);
				if (hlen < 0.05) {
					lx = this.hx;
					lz = this.hz;
					hlen = Math.sqrt(lx * lx + lz * lz);
					if (hlen < 1e-4) {
						lx = 0;
						lz = 1;
						hlen = 1;
					}
				}
				lx /= hlen;
				lz /= hlen;
				ly = 0;
			}
			const speedFraction = clamp(Math.abs(this.speed) / MAX_SPEED, 0, 1);
			const maxTurn = lerp(speedFraction, TURN_RATE_SLOW, TURN_RATE_FAST);
			const turned = this.rotateHeadingToward(lx, ly, lz, maxTurn);
			if (this.speed > 0) this.speed *= Math.max(0, 1 - TURN_LOSS * turned * turned);
		}

		// --- Throttle, coasting, brake and reverse. ---
		const cap = frayed ? FRAYED_MAX_SPEED : MAX_SPEED;
		if (forward && !back) {
			if (this.speed < 0) {
				this.speed = Math.min(0, this.speed + BRAKE);
			} else if (this.speed < cap) {
				const accel = THROTTLE_BASE + THROTTLE_LOW_SPEED_BONUS * (1 - this.speed / MAX_SPEED);
				this.speed = Math.min(cap, this.speed + accel);
			}
		} else if (back && !forward) {
			if (this.speed > 0) this.speed = Math.max(0, this.speed - BRAKE);
			else this.speed = Math.max(-REVERSE_SPEED, this.speed - REVERSE_ACCEL);
		} else if (this.speed > 0) {
			this.speed = this.speed * COAST_FACTOR - COAST_LINEAR;
			if (this.speed < 0.01) this.speed = 0;
		} else if (this.speed < 0) {
			this.speed *= 0.85;
			if (this.speed > -0.005) this.speed = 0;
		}

		// --- Dive and climb. ---
		if (this.speed > 0.05 && !frayed) {
			if (this.hy < -0.05) {
				this.speed += -this.hy * DIVE_GAIN;
			} else if (this.hy > 0.05) {
				this.speed -= this.hy * CLIMB_COST;
				if (this.speed < 0) this.speed = 0;
			}
		}
		if (this.speed > MAX_SPEED) this.speed -= (this.speed - MAX_SPEED) * OVERSPEED_DRAG;
		this.speed = Math.min(this.speed, frayed ? FRAYED_MAX_SPEED : DIVE_MAX_SPEED);

		// --- Strafe (only useful when slow) and straight up/down. ---
		const strafeInput = (right ? 1 : 0) - (left ? 1 : 0);
		const strafeTarget = strafeInput * STRAFE_MAX * (1 - clamp(Math.abs(this.speed) / MAX_SPEED, 0, 1));
		this.strafe += (strafeTarget - this.strafe) * 0.25;

		let liftTarget;
		if (frayed) liftTarget = down && !up ? -LIFT_MAX : airborne ? -FRAYED_SINK : 0;
		else liftTarget = ((up ? 1 : 0) - (down ? 1 : 0)) * LIFT_MAX;
		this.lift += (liftTarget - this.lift) * 0.2;
		if (Math.abs(this.lift) < 0.002 && liftTarget === 0) this.lift = 0;

		// --- Combine. Right-hand vector from the heading's horizontal direction. ---
		const flen = Math.sqrt(this.hx * this.hx + this.hz * this.hz);
		let rx = 0;
		let rz = 0;
		if (flen > 1e-4) {
			rx = -this.hz / flen;
			rz = this.hx / flen;
		}
		this.vx = this.hx * this.speed + rx * this.strafe;
		this.vy = this.hy * this.speed + this.lift;
		this.vz = this.hz * this.speed + rz * this.strafe;
	}

	/** Reacts to bumping into something; returns true if it was hard enough to count as a crash. */
	onCollision(horizontal, vertical, attemptedVy) {
		let crash = false;
		if (horizontal) {
			if (Math.abs(this.speed) > CRASH_SPEED) {
				crash = true;
				this.speed *= 0.3;
			} else {
				this.speed *= 0.7;
			}
		}
		if (vertical && attemptedVy < -0.4 && this.speed > CRASH_SPEED) {
			crash = true;
			this.speed *= 0.3;
		}
		return crash;
	}

	/** Rotates the heading toward a unit vector by at most maxAngle radians; returns the angle turned. */
	rotateHeadingToward(lx, ly, lz, maxAngle) {
		let dot = clamp(this.hx * lx + this.hy * ly + this.hz * lz, -1, 1);
		let angle = Math.acos(dot);
		if (angle < 1e-5) return 0;
		if (angle <= maxAngle) {
			this.hx = lx;
			this.hy = ly;
			this.hz = lz;
			return angle;
		}
		if (angle > Math.PI - 1e-3) {
			lx += -this.hz * 0.01;
			lz += this.hx * 0.01;
			const len = Math.sqrt(lx * lx + ly * ly + lz * lz);
			lx /= len;
			ly /= len;
			lz /= len;
			dot = clamp(this.hx * lx + this.hy * ly + this.hz * lz, -1, 1);
			angle = Math.acos(dot);
		}
		const t = maxAngle / angle;
		const sinA = Math.sin(angle);
		const a = Math.sin((1 - t) * angle) / sinA;
		const b = Math.sin(t * angle) / sinA;
		this.setHeading(this.hx * a + lx * b, this.hy * a + ly * b, this.hz * a + lz * b);
		return maxAngle;
	}

	/** Yaw in Minecraft degrees of the heading, or fallback when heading straight up/down. */
	headingYaw(fallback) {
		if (this.hx * this.hx + this.hz * this.hz < 1e-4) return fallback;
		return (Math.atan2(-this.hx, this.hz) * 180) / Math.PI;
	}

	velocityLength() {
		return Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz);
	}
}
