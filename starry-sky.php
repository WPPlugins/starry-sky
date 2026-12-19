<?php
/**
 * Plugin Name:       Starry Sky – Interactive Night Sky Cover Block
 * Description:       A cover-like container with a realistic black starry sky that reacts to mouse movement. Drop any blocks on top.
 * Version:           1.0.0
 * Requires at least: 6.3
 * Requires PHP:      7.2
 * Author:            Paxana Wiedeman
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       starry-sky
 *
 * @package StarrySky
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // No direct access.
}

/**
 * Register scripts, styles, and the block.
 *
 * Everything is registered as plain (already-built) assets so the plugin works
 * with no Node/npm build step. The block.json references the handles below.
 */
function starry_sky_register() {
	$url = plugin_dir_url( __FILE__ );
	$ver = '1.0.0';

	// Shared canvas star engine — used by both the editor preview and the front end.
	wp_register_script( 'starry-sky-engine', $url . 'stars.js', array(), $ver, true );

	// Editor script (block definition + inspector controls).
	wp_register_script(
		'starry-sky-editor',
		$url . 'editor.js',
		array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n', 'starry-sky-engine' ),
		$ver,
		true
	);

	// Front-end view script that boots the star engine on each block.
	wp_register_script( 'starry-sky-view', $url . 'view.js', array( 'starry-sky-engine' ), $ver, true );

	// Styles shared by editor + front end, and an editor-only layer.
	wp_register_style( 'starry-sky-style', $url . 'style.css', array(), $ver );
	wp_register_style( 'starry-sky-editor-style', $url . 'editor.css', array( 'starry-sky-style' ), $ver );

	// The block.json points at the handles registered above.
	register_block_type( __DIR__ . '/block.json' );

	/*
	 * Tell WordPress the editor script carries translatable strings, so it
	 * knows to look for a translation file for the current locale. Without
	 * this the __() calls in editor.js silently fall back to English even
	 * when a translation exists on translate.wordpress.org.
	 */
	wp_set_script_translations( 'starry-sky-editor', 'starry-sky' );
}
add_action( 'init', 'starry_sky_register' );
