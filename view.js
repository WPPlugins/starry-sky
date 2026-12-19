/**
 * Starry Sky — front-end boot.
 *
 * Finds every rendered Starry Sky block and starts the star engine on its
 * canvas, reading configuration from the canvas data-attributes.
 */
( function () {
	'use strict';

	function boot( canvas ) {
		if ( ! canvas || canvas.dataset.starryReady === '1' || ! window.StarrySky ) {
			return;
		}
		canvas.dataset.starryReady = '1';

		var density = parseFloat( canvas.getAttribute( 'data-density' ) );
		if ( isNaN( density ) ) {
			density = 1;
		}

		var meteorRate = parseFloat( canvas.getAttribute( 'data-rate' ) );
		if ( isNaN( meteorRate ) ) {
			meteorRate = 4;
		}

		window.StarrySky.create( canvas, {
			density: density,
			interactive: canvas.getAttribute( 'data-interactive' ) !== '0',
			twinkle: canvas.getAttribute( 'data-twinkle' ) !== '0',
			shootingStars: canvas.getAttribute( 'data-shooting' ) !== '0',
			meteorRate: meteorRate
		} );
	}

	function init() {
		var canvases = document.querySelectorAll(
			'.wp-block-starry-sky .starry-sky__canvas'
		);
		for ( var i = 0; i < canvases.length; i++ ) {
			boot( canvases[ i ] );
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
