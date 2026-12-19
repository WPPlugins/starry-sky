/**
 * Starry Sky — canvas star engine.
 *
 * Exposes window.StarrySky.create( canvas, options ) which paints a realistic
 * night sky onto the given <canvas> and makes it react to the pointer. Used by
 * both the block editor preview and the front end.
 *
 * options:
 *   density     {number}  star-count multiplier (default 1)
 *   interactive {boolean} enable pointer parallax + repulsion (default true)
 *   twinkle     {boolean} enable brightness twinkle (default true)
 *
 * Returns { destroy() } to tear everything down.
 */
( function () {
	'use strict';

	var STAR_COLORS = [
		// Weighted toward white / blue-white to look like a real sky.
		{ c: '255,255,255', w: 0.52 }, // white
		{ c: '201,224,255', w: 0.2 },  // blue-white (hot stars)
		{ c: '255,247,224', w: 0.14 }, // warm white
		{ c: '255,214,170', w: 0.09 }, // orange
		{ c: '255,183,161', w: 0.05 }  // reddish (cool stars)
	];

	function pickColor() {
		var r = Math.random();
		var acc = 0;
		for ( var i = 0; i < STAR_COLORS.length; i++ ) {
			acc += STAR_COLORS[ i ].w;
			if ( r <= acc ) {
				return STAR_COLORS[ i ].c;
			}
		}
		return '255,255,255';
	}

	/**
	 * Bake a glowing star into an offscreen canvas so we can draw it cheaply with
	 * drawImage() instead of building a gradient every frame.
	 */
	function makeSprite( color, withSpikes ) {
		var size = 64;
		var half = size / 2;
		var c = document.createElement( 'canvas' );
		c.width = size;
		c.height = size;
		var g = c.getContext( '2d' );

		// Soft round glow.
		var grad = g.createRadialGradient( half, half, 0, half, half, half );
		grad.addColorStop( 0.0, 'rgba(' + color + ',1)' );
		grad.addColorStop( 0.18, 'rgba(' + color + ',0.85)' );
		grad.addColorStop( 0.4, 'rgba(' + color + ',0.22)' );
		grad.addColorStop( 0.75, 'rgba(' + color + ',0.05)' );
		grad.addColorStop( 1.0, 'rgba(' + color + ',0)' );
		g.fillStyle = grad;
		g.fillRect( 0, 0, size, size );

		// Diffraction spikes for the brightest stars (that camera/eye "sparkle").
		if ( withSpikes ) {
			g.save();
			g.translate( half, half );
			g.globalCompositeOperation = 'lighter';
			for ( var k = 0; k < 2; k++ ) {
				var lg = g.createLinearGradient( -half, 0, half, 0 );
				lg.addColorStop( 0, 'rgba(' + color + ',0)' );
				lg.addColorStop( 0.5, 'rgba(' + color + ',0.7)' );
				lg.addColorStop( 1, 'rgba(' + color + ',0)' );
				g.fillStyle = lg;
				g.fillRect( -half, -0.75, size, 1.5 );
				g.rotate( Math.PI / 2 );
			}
			g.restore();
		}

		return c;
	}

	function create( canvas, options ) {
		options = options || {};
		var ctx = canvas.getContext( '2d' );
		if ( ! ctx ) {
			return { destroy: function () {} };
		}

		// Only ever one engine per canvas. If a previous instance is still
		// attached (e.g. the editor re-rendered the block), tear it down first
		// so animation loops and their meteor timers can't stack up.
		if ( canvas.__starrySky && canvas.__starrySky.destroy ) {
			canvas.__starrySky.destroy();
		}

		var density = typeof options.density === 'number' ? options.density : 1;
		var interactive = options.interactive !== false;
		var twinkle = options.twinkle !== false;
		var shootingStars = options.shootingStars !== false;
		// Ambient shooting stars per minute (0 = none).
		var meteorRate =
			typeof options.meteorRate === 'number' ? options.meteorRate : 4;

		var reduceMotion =
			window.matchMedia &&
			window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;

		var dpr = Math.min( window.devicePixelRatio || 1, 2 );
		var w = 0;
		var h = 0;
		var stars = [];
		var meteors = []; // Active shooting stars.
		var lastTime = 0; // For frame-rate-independent motion.
		// Countdown (ms) to the next ambient meteor. The first one comes a little
		// sooner than the steady cadence so the effect is noticeable.
		var ambientTimer = nextAmbientDelay() * 0.5;
		var raf = null;
		var running = false;
		var visible = true;

		// Pointer state (canvas-space). `target` is where the pointer is; `eased`
		// smoothly chases it so the parallax feels weighty rather than jittery.
		var pointer = {
			tx: 0,
			ty: 0,
			ex: 0,
			ey: 0,
			inside: false,
			seen: false
		};

		// Pre-baked sprites keyed by "color|spikes".
		var spriteCache = {};
		function getSprite( color, spikes ) {
			var key = color + ( spikes ? '|s' : '' );
			if ( ! spriteCache[ key ] ) {
				spriteCache[ key ] = makeSprite( color, spikes );
			}
			return spriteCache[ key ];
		}

		function buildStars() {
			// Roughly one star per ~2200px² of area, scaled by density, clamped.
			var count = Math.round( ( ( w * h ) / 2200 ) * density );
			count = Math.max( 40, Math.min( count, 1200 ) );

			stars = [];
			for ( var i = 0; i < count; i++ ) {
				var depth = Math.random(); // 0 = far, 1 = near.
				var bright = Math.random();
				var color = pickColor();
				var spikes = bright > 0.94; // Only the very brightest sparkle.

				stars.push( {
					bx: Math.random() * w, // Home position.
					by: Math.random() * h,
					z: depth,
					r: ( 0.5 + depth * 1.7 ) * ( 0.7 + bright * 0.9 ), // Core radius.
					color: color,
					sprite: getSprite( color, spikes ),
					baseAlpha: 0.45 + bright * 0.55,
					twPhase: Math.random() * Math.PI * 2,
					twSpeed: 0.4 + Math.random() * 1.3,
					// Live offset produced by local repulsion (springs back to 0).
					ox: 0,
					oy: 0
				} );
			}
		}

		/**
		 * Launch a shooting star from (x, y). It streaks away on a downward
		 * diagonal, leaving a fading tail, then burns out.
		 */
		function pushMeteor( x, y, dir, big ) {
			// Keep things sane if meteors somehow pile up.
			if ( meteors.length > 14 ) {
				meteors.shift();
			}

			// Slightly bluish-white, like a real meteor.
			var color = Math.random() < 0.25 ? '201,224,255' : '255,255,255';

			meteors.push( {
				x: x,
				y: y,
				dir: dir,
				speed: ( big ? 0.5 : 0.42 ) + Math.random() * 0.32, // px per ms
				len: ( big ? 140 : 90 ) + Math.random() * 130, // trail length
				width: 1.6 + Math.random() * 1.2,
				color: color,
				age: 0,
				life: ( big ? 900 : 620 ) + Math.random() * 520 // ms
			} );

			start(); // Make sure the loop is running to animate it.
		}

		// A shooting star launched from a click point.
		function spawnMeteor( x, y ) {
			if ( ! shootingStars || reduceMotion ) {
				return;
			}
			// Downward diagonal, randomly to the left or right.
			var base = ( 18 + Math.random() * 50 ) * ( Math.PI / 180 );
			var dir = Math.random() < 0.5 ? base : Math.PI - base;
			pushMeteor( x, y, dir, false );
		}

		// A random, unprompted shooting star (starts high, streaks toward the
		// middle so it stays on screen a while).
		function spawnAmbientMeteor() {
			if ( reduceMotion ) {
				return;
			}
			var x = Math.random() * w;
			var y = ( -0.05 + Math.random() * 0.35 ) * h;
			var base = ( 20 + Math.random() * 45 ) * ( Math.PI / 180 );
			var dir = x < w / 2 ? base : Math.PI - base; // Steer inward.
			pushMeteor( x, y, dir, true );
		}

		// Randomised delay (ms) until the next ambient meteor, derived from the
		// per-minute rate with ±40% jitter so it doesn't feel metronomic.
		function nextAmbientDelay() {
			if ( meteorRate <= 0 ) {
				return Infinity;
			}
			var base = 60000 / meteorRate;
			return base * ( 0.6 + Math.random() * 0.8 );
		}

		function updateAndDrawMeteors( dt ) {
			if ( ! meteors.length ) {
				return;
			}
			var headSprite = getSprite( '255,255,255', false );

			for ( var i = meteors.length - 1; i >= 0; i-- ) {
				var m = meteors[ i ];
				m.age += dt;
				if ( m.age >= m.life ) {
					meteors.splice( i, 1 );
					continue;
				}

				var move = m.speed * dt;
				m.x += Math.cos( m.dir ) * move;
				m.y += Math.sin( m.dir ) * move;

				// Fade in quickly, then out over the remaining life.
				var lifeT = m.age / m.life;
				var fade = lifeT < 0.12 ? lifeT / 0.12 : 1 - ( lifeT - 0.12 ) / 0.88;
				fade = Math.max( 0, Math.min( 1, fade ) );

				var tailX = m.x - Math.cos( m.dir ) * m.len;
				var tailY = m.y - Math.sin( m.dir ) * m.len;

				var grad = ctx.createLinearGradient( m.x, m.y, tailX, tailY );
				grad.addColorStop( 0, 'rgba(' + m.color + ',' + 0.95 * fade + ')' );
				grad.addColorStop( 0.35, 'rgba(' + m.color + ',' + 0.28 * fade + ')' );
				grad.addColorStop( 1, 'rgba(' + m.color + ',0)' );

				ctx.globalAlpha = 1;
				ctx.strokeStyle = grad;
				ctx.lineWidth = m.width;
				ctx.lineCap = 'round';
				ctx.beginPath();
				ctx.moveTo( m.x, m.y );
				ctx.lineTo( tailX, tailY );
				ctx.stroke();

				// Bright glowing head.
				var d = m.width * 7;
				ctx.globalAlpha = fade;
				ctx.drawImage( headSprite, m.x - d / 2, m.y - d / 2, d, d );
				ctx.globalAlpha = 1;
			}
		}

		function resize() {
			var rect = canvas.getBoundingClientRect();
			w = Math.max( 1, rect.width );
			h = Math.max( 1, rect.height );
			canvas.width = Math.floor( w * dpr );
			canvas.height = Math.floor( h * dpr );
			ctx.setTransform( dpr, 0, 0, dpr, 0, 0 );
			buildStars();
			if ( reduceMotion ) {
				drawFrame( 0 ); // Static single paint.
			}
		}

		function drawBackground() {
			// Subtle vignette / faint nebula glow so it isn't a flat black slab.
			// (The solid sky colour itself comes from the block's CSS background.)
			var cx = w * 0.5;
			var cy = h * 0.42;
			var grad = ctx.createRadialGradient(
				cx,
				cy,
				0,
				cx,
				cy,
				Math.max( w, h ) * 0.75
			);
			grad.addColorStop( 0, 'rgba(40,52,88,0.28)' );
			grad.addColorStop( 0.5, 'rgba(18,22,42,0.12)' );
			grad.addColorStop( 1, 'rgba(0,0,0,0)' );
			ctx.fillStyle = grad;
			ctx.fillRect( 0, 0, w, h );
		}

		function drawFrame( time ) {
			// Milliseconds since the last frame, clamped so a backgrounded tab
			// doesn't produce a huge jump when it resumes.
			var dt = lastTime ? Math.min( 50, time - lastTime ) : 16;
			lastTime = time;

			// Occasionally launch a meteor on its own. Because this rides the
			// animation clock, it only advances while the block is on-screen.
			if ( meteorRate > 0 && ! reduceMotion ) {
				ambientTimer -= dt;
				if ( ambientTimer <= 0 ) {
					spawnAmbientMeteor();
					ambientTimer = nextAmbientDelay();
				}
			}

			ctx.clearRect( 0, 0, w, h );
			drawBackground();

			// Ease the pointer toward its target for smooth parallax.
			pointer.ex += ( pointer.tx - pointer.ex ) * 0.07;
			pointer.ey += ( pointer.ty - pointer.ey ) * 0.07;

			// Parallax vector = eased pointer offset from centre.
			var px = interactive && pointer.seen ? pointer.ex - w / 2 : 0;
			var py = interactive && pointer.seen ? pointer.ey - h / 2 : 0;

			var t = time * 0.001;
			var repelR = Math.max( 90, Math.min( w, h ) * 0.16 );
			var repelR2 = repelR * repelR;

			ctx.globalCompositeOperation = 'lighter'; // Additive glow.

			for ( var i = 0; i < stars.length; i++ ) {
				var s = stars[ i ];

				// Parallax: nearer stars (higher z) shift more than distant ones,
				// and move *against* the pointer so the field feels 3-D.
				var x = s.bx - px * s.z * 0.05;
				var y = s.by - py * s.z * 0.05;

				// Local repulsion: stars near the cursor get pushed away, then
				// spring back — the "push and pull".
				if ( interactive && pointer.inside && ! reduceMotion ) {
					var dx = x - pointer.ex;
					var dy = y - pointer.ey;
					var d2 = dx * dx + dy * dy;
					if ( d2 < repelR2 && d2 > 0.0001 ) {
						var dist = Math.sqrt( d2 );
						var force = 1 - dist / repelR;
						var push = force * force * 34 * ( 0.4 + s.z );
						s.ox += ( ( dx / dist ) * push - s.ox ) * 0.2;
						s.oy += ( ( dy / dist ) * push - s.oy ) * 0.2;
					}
				}
				// Spring the repulsion offset back home every frame.
				s.ox *= 0.9;
				s.oy *= 0.9;
				x += s.ox;
				y += s.oy;

				// Twinkle.
				var alpha = s.baseAlpha;
				if ( twinkle && ! reduceMotion ) {
					alpha =
						s.baseAlpha *
						( 0.62 + 0.38 * Math.sin( t * s.twSpeed + s.twPhase ) );
				}

				// Draw the baked sprite scaled to the star's glow size.
				var d = s.r * 7;
				ctx.globalAlpha = Math.max( 0, Math.min( 1, alpha ) );
				ctx.drawImage( s.sprite, x - d / 2, y - d / 2, d, d );
			}

			ctx.globalAlpha = 1;

			// Shooting stars draw on top, still with additive glow.
			updateAndDrawMeteors( dt );

			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'source-over';
		}

		function loop( time ) {
			drawFrame( time );
			raf = window.requestAnimationFrame( loop );
		}

		function start() {
			if ( running || reduceMotion ) {
				return;
			}
			running = true;
			raf = window.requestAnimationFrame( loop );
		}

		function stop() {
			running = false;
			if ( raf ) {
				window.cancelAnimationFrame( raf );
				raf = null;
			}
		}

		// --- Event wiring -------------------------------------------------

		function onPointerMove( e ) {
			var rect = canvas.getBoundingClientRect();
			var x = e.clientX - rect.left;
			var y = e.clientY - rect.top;
			pointer.tx = x;
			pointer.ty = y;
			pointer.seen = true;
			pointer.inside = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;
		}

		function onPointerLeaveWindow() {
			// Let the field drift back to rest.
			pointer.inside = false;
			pointer.tx = w / 2;
			pointer.ty = h / 2;
		}

		// Click anywhere on the sky to launch a shooting star from that point.
		// We never call preventDefault, so links/buttons on top still work.
		function onPointerDown( e ) {
			var rect = canvas.getBoundingClientRect();
			var x = e.clientX - rect.left;
			var y = e.clientY - rect.top;
			if ( x >= 0 && x <= rect.width && y >= 0 && y <= rect.height ) {
				spawnMeteor( x, y );
			}
		}

		window.addEventListener( 'pointermove', onPointerMove, { passive: true } );
		window.addEventListener( 'blur', onPointerLeaveWindow );
		document.addEventListener( 'mouseleave', onPointerLeaveWindow );
		if ( shootingStars ) {
			window.addEventListener( 'pointerdown', onPointerDown, { passive: true } );
		}

		var ro = null;
		if ( window.ResizeObserver ) {
			ro = new ResizeObserver( function () {
				resize();
			} );
			ro.observe( canvas );
		} else {
			window.addEventListener( 'resize', resize );
		}

		// Pause the animation whenever the block scrolls out of view.
		var io = null;
		if ( window.IntersectionObserver ) {
			io = new IntersectionObserver(
				function ( entries ) {
					visible = entries[ 0 ] && entries[ 0 ].isIntersecting;
					if ( visible ) {
						start();
					} else {
						stop();
					}
				},
				{ threshold: 0.01 }
			);
			io.observe( canvas );
		}

		// --- Boot ---------------------------------------------------------

		var api = {
			destroy: function () {
				stop();
				window.removeEventListener( 'pointermove', onPointerMove );
				window.removeEventListener( 'pointerdown', onPointerDown );
				window.removeEventListener( 'blur', onPointerLeaveWindow );
				document.removeEventListener( 'mouseleave', onPointerLeaveWindow );
				if ( ro ) {
					ro.disconnect();
				} else {
					window.removeEventListener( 'resize', resize );
				}
				if ( io ) {
					io.disconnect();
				}
				if ( canvas.__starrySky === api ) {
					canvas.__starrySky = null;
				}
			}
		};

		canvas.__starrySky = api; // Mark this canvas as owned.
		resize();
		if ( ! io ) {
			start();
		}

		return api;
	}

	window.StarrySky = window.StarrySky || {};
	window.StarrySky.create = create;
} )();
