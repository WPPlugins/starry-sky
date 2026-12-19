/**
 * Starry Sky — block editor definition.
 *
 * Written with wp.element.createElement (no JSX) so it needs no build step.
 */
( function ( blocks, blockEditor, components, element, i18n ) {
	'use strict';

	var el = element.createElement;
	var Fragment = element.Fragment;
	var useRef = element.useRef;
	var useEffect = element.useEffect;
	var __ = i18n.__;

	var useBlockProps = blockEditor.useBlockProps;
	var useInnerBlocksProps = blockEditor.useInnerBlocksProps;
	var InspectorControls = blockEditor.InspectorControls;
	var BlockControls = blockEditor.BlockControls;
	var BlockVerticalAlignmentToolbar = blockEditor.BlockVerticalAlignmentToolbar;
	var PanelColorSettings = blockEditor.PanelColorSettings;

	var PanelBody = components.PanelBody;
	var RangeControl = components.RangeControl;
	var ToggleControl = components.ToggleControl;

	var TEMPLATE = [
		[
			'core/heading',
			{
				textAlign: 'center',
				level: 2,
				placeholder: __( 'Reach for the stars…', 'starry-sky' ),
				style: { color: { text: '#ffffff' } }
			}
		]
	];

	function edit( props ) {
		var attributes = props.attributes;
		var setAttributes = props.setAttributes;
		var canvasRef = useRef( null );

		var blockProps = useBlockProps( {
			className:
				'wp-block-starry-sky is-vertically-aligned-' +
				attributes.verticalAlignment,
			style: {
				minHeight: attributes.minHeight + 'px',
				backgroundColor: attributes.skyColor
			}
		} );

		var innerBlocksProps = useInnerBlocksProps(
			{ className: 'starry-sky__inner' },
			{ template: TEMPLATE, templateLock: false }
		);

		// Live starfield preview inside the editor.
		useEffect(
			function () {
				var canvas = canvasRef.current;
				if ( ! canvas || ! window.StarrySky ) {
					return undefined;
				}
				var inst = window.StarrySky.create( canvas, {
					density: attributes.starDensity,
					interactive: attributes.interactive,
					twinkle: attributes.twinkle,
					shootingStars: attributes.shootingStars,
					meteorRate: attributes.meteorRate
				} );
				return function () {
					if ( inst ) {
						inst.destroy();
					}
				};
			},
			[
				attributes.starDensity,
				attributes.interactive,
				attributes.twinkle,
				attributes.shootingStars,
				attributes.meteorRate,
				attributes.skyColor
			]
		);

		return el(
			Fragment,
			null,
			el(
				BlockControls,
				null,
				el( BlockVerticalAlignmentToolbar, {
					value: attributes.verticalAlignment,
					onChange: function ( value ) {
						setAttributes( { verticalAlignment: value || 'center' } );
					}
				} )
			),
			el(
				InspectorControls,
				null,
				el(
					PanelBody,
					{ title: __( 'Sky settings', 'starry-sky' ), initialOpen: true },
					el( RangeControl, {
						label: __( 'Minimum height (px)', 'starry-sky' ),
						value: attributes.minHeight,
						onChange: function ( value ) {
							setAttributes( { minHeight: value || 500 } );
						},
						min: 150,
						max: 1200,
						step: 10
					} ),
					el( RangeControl, {
						label: __( 'Star density', 'starry-sky' ),
						value: attributes.starDensity,
						onChange: function ( value ) {
							setAttributes( {
								starDensity: value == null ? 1 : value
							} );
						},
						min: 0.2,
						max: 3,
						step: 0.1
					} ),
					el( ToggleControl, {
						label: __( 'React to mouse movement', 'starry-sky' ),
						help: __(
							'Push and pull the stars as the pointer moves.',
							'starry-sky'
						),
						checked: attributes.interactive,
						onChange: function ( value ) {
							setAttributes( { interactive: value } );
						}
					} ),
					el( ToggleControl, {
						label: __( 'Twinkle', 'starry-sky' ),
						checked: attributes.twinkle,
						onChange: function ( value ) {
							setAttributes( { twinkle: value } );
						}
					} ),
					el( ToggleControl, {
						label: __( 'Shooting star on click', 'starry-sky' ),
						help: __(
							'Launch a shooting star from wherever the sky is clicked.',
							'starry-sky'
						),
						checked: attributes.shootingStars,
						onChange: function ( value ) {
							setAttributes( { shootingStars: value } );
						}
					} ),
					el( RangeControl, {
						label: __( 'Shooting stars per minute', 'starry-sky' ),
						help: __(
							'How often a shooting star drifts by on its own. Set to 0 for none.',
							'starry-sky'
						),
						value: attributes.meteorRate,
						onChange: function ( value ) {
							setAttributes( {
								meteorRate: value == null ? 0 : value
							} );
						},
						min: 0,
						max: 30,
						step: 1
					} )
				),
				el( PanelColorSettings, {
					title: __( 'Sky colour', 'starry-sky' ),
					initialOpen: false,
					colorSettings: [
						{
							value: attributes.skyColor,
							onChange: function ( value ) {
								setAttributes( { skyColor: value || '#05060a' } );
							},
							label: __( 'Background', 'starry-sky' )
						}
					]
				} )
			),
			el(
				'div',
				blockProps,
				el( 'canvas', {
					ref: canvasRef,
					className: 'starry-sky__canvas',
					'aria-hidden': 'true'
				} ),
				el( 'div', innerBlocksProps )
			)
		);
	}

	function save( props ) {
		var attributes = props.attributes;

		var blockProps = useBlockProps.save( {
			className:
				'wp-block-starry-sky is-vertically-aligned-' +
				attributes.verticalAlignment,
			style: {
				minHeight: attributes.minHeight + 'px',
				backgroundColor: attributes.skyColor
			}
		} );

		var innerBlocksProps = useInnerBlocksProps.save( {
			className: 'starry-sky__inner'
		} );

		return el(
			'div',
			blockProps,
			el( 'canvas', {
				className: 'starry-sky__canvas',
				'aria-hidden': 'true',
				'data-density': attributes.starDensity,
				'data-interactive': attributes.interactive ? '1' : '0',
				'data-twinkle': attributes.twinkle ? '1' : '0',
				'data-shooting': attributes.shootingStars ? '1' : '0',
				'data-rate': attributes.meteorRate
			} ),
			el( 'div', innerBlocksProps )
		);
	}

	blocks.registerBlockType( 'starry/sky', {
		edit: edit,
		save: save
	} );
} )(
	window.wp.blocks,
	window.wp.blockEditor,
	window.wp.components,
	window.wp.element,
	window.wp.i18n
);
