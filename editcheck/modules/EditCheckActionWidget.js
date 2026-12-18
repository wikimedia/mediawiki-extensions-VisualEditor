/**
 * EditCheckActionWidget
 *
 * @class
 * @extends OO.ui.MessageWidget
 *
 * @param {Object} config Configuration options
 * @param {string} config.type Type of message (e.g., 'warning', 'error')
 * @param {string} config.name Unique name of the action
 * @param {string} [config.checkName] Registered name of the check that made the action
 * @param {string} [config.configAnchor] Anchor of the action's row on Special:EditChecks
 * @param {string|jQuery|Function|OO.ui.HtmlSnippet} config.label Title, in the format [verb] [noun]
 * @param {string|jQuery|Function|OO.ui.HtmlSnippet} [config.subtitle] Subtitle, shown when expanded.
 *  Defaults to a notice for experimental checks.
 * @param {string|jQuery|Function|OO.ui.HtmlSnippet} config.message Description, at most 5 lines
 * @param {jQuery} [config.bodyContent] Additional body content, shown after the description
 * @param {string|jQuery|Function|OO.ui.HtmlSnippet} [config.prompt] Question before the actions, at most 2 lines
 * @param {string} [config.attribution] Who or what flagged the issue: 'ai' or 'human'
 * @param {jQuery|string|Function|OO.ui.HtmlSnippet} [config.attributionLabel] Attribution text,
 *  to replace the default text of the attribution type
 * @param {string} [config.icon] Icon name
 * @param {boolean} [config.singleAction] This is the only action shown
 * @param {Object[]} [config.choices] User choices
 * @param {string} [config.mode] Mode for the action set widget
 * @param {boolean} [config.suggestion] This is a suggestion
 * @param {boolean} [config.experimental] This is an experimental check (not enabled by default)
 * @param {boolean} [config.overflowMenu=false] Show the overflow (···) menu
 * @param {boolean} [config.collapsible=true] Whether the widget can be expanded out of its collapsed state
 */
mw.editcheck.EditCheckActionWidget = function MWEditCheckActionWidget( config ) {
	this.singleAction = config.singleAction;
	this.collapsible = config.collapsible !== false;
	this.mode = config.mode || '';
	this.suggestion = config.suggestion;

	this.name = config.name;
	// this.name can hold a community rule ID. Metrics need the bounded name.
	this.checkName = config.checkName || config.name;
	this.configAnchor = config.configAnchor || this.checkName;
	this.overflowMenu = !!config.overflowMenu;

	this.actions = new OO.ui.ActionSet();
	this.actions.connect( this, {
		change: 'onActionsChange',
		click: [ 'emit', 'actionClick' ]
	} );

	mw.editcheck.EditCheckActionWidget.super.call( this, config );

	let subtitle = OO.ui.resolveMsg( config.subtitle );
	if ( config.experimental ) {
		// only update to experimental lightbulb icon when it's a suggestion; we don't have an experimental check icon atm
		if ( config.suggestion ) {
			this.setIcon( 'lightbulbDashed' );
		}
		subtitle = subtitle || ( config.suggestion ?
			ve.msg( 'editcheck-experimental-subheading-suggestion' ) :
			ve.msg( 'editcheck-experimental-subheading-check' ) );
	}
	this.subtitle = null;
	if ( subtitle ) {
		this.subtitle = new OO.ui.LabelWidget( {
			label: subtitle,
			classes: [ 've-ui-editCheckActionWidget-subtitle' ]
		} );
		this.$element.append( this.subtitle.$element );
	}

	this.suggestionFeedbackMenuSelect = null;
	this.inactiveSelectionElements = null;
	this.feedbackDeferred = null;

	this.collapsed = false;
	this.message = new OO.ui.LabelWidget( { label: config.message } );
	mw.editcheck.trackActionLinks( this.message.$element, this.name, 'click-learn-more' );
	ve.targetLinksToNewWindow( this.message.$element[ 0 ] );

	const resolvedPrompt = OO.ui.resolveMsg( config.prompt );
	this.prompt = resolvedPrompt && new OO.ui.LabelWidget( {
		label: resolvedPrompt,
		classes: [ 've-ui-editCheckActionWidget-prompt' ]
	} );
	this.$actions = $( '<div>' ).addClass( 've-ui-editCheckActionWidget-actions oo-ui-element-hidden' );
	if ( this.prompt ) {
		this.$actions.addClass( 've-ui-editCheckActionWidget-actions-prompted' )
			.append( this.prompt.$element );
	}
	if ( config.choices ) {
		this.actions.add( config.choices.map(
			( choice ) => new OO.ui.ActionWidget( ve.extendObject( { modes: [ '' ], framed: true }, choice ) )
		) );
	}
	this.actions.setMode( this.mode );

	this.$element.on( {
		click: this.onClick.bind( this ),
		mouseenter: this.onMouseEnter.bind( this ),
		mouseleave: this.onMouseLeave.bind( this )
	} );

	this.$bodyContent = $( '<div>' ).addClass( 've-ui-editCheckActionWidget-bodyContent' );
	this.setBodyContent( config.bodyContent );

	this.$body = $( '<div>' )
		.append( this.message.$element, this.$bodyContent, this.$actions )
		.addClass( 've-ui-editCheckActionWidget-body' );

	this.attribution = this.buildAttribution( config.attribution, config.attributionLabel );
	if ( this.attribution ) {
		this.$body.append( this.attribution.$element );
		// TODO: Give this action a more generic event name
		mw.editcheck.trackActionLinks( this.attribution.$element, this.name, 'click-model-card' );
		ve.targetLinksToNewWindow( this.attribution.$element[ 0 ] );
	}

	if ( this.suggestion ) {
		this.$element.addClass( 've-ui-editCheckActionWidget-suggestion' );
	}

	if ( this.overflowMenu ) {
		this.$actions.addClass( 've-ui-editCheckActionWidget-actions-hasOverflowMenu' );
		this.suggestionFeedbackMenuSelect = new OO.ui.ButtonMenuSelectWidget( {
			label: ve.msg( 'editcheck-overflowmenu-label' ),
			icon: 'ellipsis',
			framed: false,
			invisibleLabel: true,
			classes: [ 've-ui-editCheckActionWidget-overflowMenu' ],
			$overlay: true,
			menu: {
				verticalPosition: OO.ui.isMobile() ? 'above' : 'below',
				horizontalPosition: 'end',
				items: [
					new OO.ui.MenuOptionWidget( {
						data: ve.msg( 'visualeditor-suggestion-link' ),
						label: ve.msg( 'editcheck-suggestionfeedback-label-about' )
					} ),
					new OO.ui.MenuOptionWidget( {
						// mw.Title escapes the fragment
						data: 'Special:EditChecks#' + this.configAnchor,
						label: ve.msg( 'editcheck-suggestionfeedback-label-configuration' )
					} ),
					...( config.experimental ? [ new OO.ui.MenuOptionWidget( {
						data: 'Special:EditChecks#experimental-checks',
						label: ve.msg( 'editcheck-suggestionfeedback-label-experimental' )
					} ) ] : [] ),
					new OO.ui.MenuOptionWidget( {
						data: 'feedback',
						label: ve.msg( 'editcheck-suggestionfeedback-label-report' )
					} )
				]
			}
		} );
		this.suggestionFeedbackMenuSelect.getMenu().on( 'choose', ( menuOption ) => {
			const choice = menuOption.getData();
			if ( choice === 'feedback' ) {
				this.onFeedbackSelect();
			} else if ( !choice ) {
				return;
			} else {
				window.open( mw.libs.ve.resolveUrlOrTitle( choice ) );
			}
		} );
		this.$actions.append( this.suggestionFeedbackMenuSelect.$element );
	}

	this.$element
		.append( this.$body )
		.addClass( 've-ui-editCheckActionWidget' )
		.toggleClass( 've-ui-editCheckActionWidget-frozen', !this.collapsible );
};

/* Inheritance */

OO.inheritClass( mw.editcheck.EditCheckActionWidget, OO.ui.MessageWidget );

mw.editcheck.EditCheckActionWidget.static.iconMap = ve.copy( mw.editcheck.EditCheckActionWidget.static.iconMap );
mw.editcheck.EditCheckActionWidget.static.iconMap.progressive = 'lightbulb';

/**
 * Icons for each attribution type
 *
 * TODO: Use 'userActive' for human attribution once OOUI has it (cdxIconUserActive)
 *
 * @static
 * @type {Object.<string,string>}
 */
mw.editcheck.EditCheckActionWidget.static.attributionIcons = {
	ai: 'robot',
	human: 'userAvatar'
};

/**
 * Default text for each attribution type
 *
 * @static
 * @type {Object.<string,string>}
 */
mw.editcheck.EditCheckActionWidget.static.attributionMessages = {
	ai: 'editcheck-attribution-ai',
	human: 'editcheck-attribution-human'
};

/* Events */

/**
 * Fired when the user toggles the collapsed state of the widget.
 *
 * @event mw.editcheck.EditCheckActionWidget#togglecollapse
 */

/**
 * Fired when action set emits a click event
 *
 * @event mw.editcheck.EditCheckActionWidget#actionClick
 */

/* Methods */

/**
 * Remove the elements that this widget added outside of its own element
 *
 * Call this when the widget is removed from the page.
 */
mw.editcheck.EditCheckActionWidget.prototype.destroy = function () {
	if ( this.suggestionFeedbackMenuSelect ) {
		const menu = this.suggestionFeedbackMenuSelect.getMenu();
		// Close the menu first, to remove its document and window handlers
		menu.toggle( false );
		// The menu is in the overlay, not in this.$element
		menu.$element.remove();
	}
};

/**
 * Set the mode
 *
 * @param {string} mode
 */
mw.editcheck.EditCheckActionWidget.prototype.setMode = function ( mode ) {
	this.mode = mode;
	this.actions.setMode( mode );
};

/**
 * Set the message body of the widget and add click tracking + link modifiers
 *
 * Created solely for use by SourceVerificationEditCheck to update the message body when
 * citation numbers change. This may be unnecessary if we can just rerender the action instead.
 *
 * @param {string|jQuery|Function|OO.ui.HtmlSnippet} message Body message
 */
mw.editcheck.EditCheckActionWidget.prototype.setMessage = function ( message ) {
	this.message.setLabel( message );
	mw.editcheck.trackActionLinks( this.message.$element, this.name, 'click-learn-more' );
	ve.targetLinksToNewWindow( this.message.$element[ 0 ] );
};

/**
 * Set the additional body content shown after the description
 *
 * @param {jQuery} [$content] Content, or nothing to clear it
 */
mw.editcheck.EditCheckActionWidget.prototype.setBodyContent = function ( $content ) {
	// $content is DOM built by the check, not an HTML string
	// eslint-disable-next-line no-jquery/no-append-html
	this.$bodyContent
		.empty()
		.append( $content || [] )
		.toggleClass( 'oo-ui-element-hidden', !$content || !$content.length );
	ve.targetLinksToNewWindow( this.$bodyContent[ 0 ] );
};

/**
 * Build the attribution footer, which says who or what flagged the issue
 *
 * @param {string} [type] 'ai' or 'human'
 * @param {jQuery|string|Function|OO.ui.HtmlSnippet} [label] Text to replace the default text of the type
 * @return {OO.ui.MessageWidget|null}
 */
mw.editcheck.EditCheckActionWidget.prototype.buildAttribution = function ( type, label ) {
	const messageKey = this.constructor.static.attributionMessages[ type ];
	if ( !messageKey ) {
		return null;
	}
	return new OO.ui.MessageWidget( {
		icon: this.constructor.static.attributionIcons[ type ],
		// The following messages are used here:
		// * editcheck-attribution-ai
		// * editcheck-attribution-human
		label: label || ve.msg( messageKey ),
		inline: true,
		classes: [ 've-ui-editCheckActionWidget-footer', 've-ui-editCheckActionWidget-attribution' ]
	} );
};

/**
 * Open suggestion mode feedback dialog
 */
mw.editcheck.EditCheckActionWidget.prototype.onFeedbackSelect = function () {

	const pageLink = () => {
		const interwikiPrefixes = {
			wikipedia: 'w',
			wiktionary: 'wikt',
			wikibooks: 'b',
			wikinews: 'n',
			wikiquote: 'q',
			wikisource: 's',
			wikiversity: 'v',
			wikivoyage: 'voy'
		};

		const title = mw.Title.newFromText( mw.config.get( 'wgRelevantPageName' ) );
		const text = title.getPrefixedText();
		const server = new URL( mw.config.get( 'wgCanonicalServer' ) );
		const match = server.hostname.match( /^([a-z0-9-]+)\.([a-z]+)\.org$/ );
		const prefix = match && interwikiPrefixes[ match[ 2 ] ];
		if ( prefix ) {
			return `[[:${ prefix }:${ match[ 1 ] }:${ text }|${ text }]]`;
		}
		return `[${ server.origin }${ title.getUrl() } ${ text }]`;
	};
	const wikiID = mw.config.get( 'wgWikiID' );
	const contents = {
		subject: `${ this.name } on ${ pageLink() } at ${ wikiID }`
	};
	if ( !this.feedbackPromise ) {
		this.feedbackPromise = mw.loader.using( 'mediawiki.feedback' ).then( () => {

			const feedbackConfig = {
				bugsLink: 'https://phabricator.wikimedia.org/maniphest/task/edit/form/1/?project=PHID-PROJ-g4joo7tiwslypfpk5lkv'
			};

			// TextMatch suggestions are configured on-wiki so their feedback can be directed
			// to a separate wiki-specific page from other suggestions (T426271).
			const veConfig = mw.config.get( 'wgVisualEditorConfig' );
			const isTextMatch = this.name.indexOf( 'textMatch-' ) === 0;
			const apiUrl = isTextMatch && veConfig.textMatchFeedbackAPIURL ?
				veConfig.textMatchFeedbackAPIURL :
				veConfig.suggestionFeedbackAPIURL;
			const feedbackTitle = isTextMatch && veConfig.textMatchFeedbackTitle ?
				veConfig.textMatchFeedbackTitle :
				veConfig.suggestionFeedbackTitle;
			if ( apiUrl ) {
				feedbackConfig.apiUrl = apiUrl;
				feedbackConfig.title = new mw.Title( feedbackTitle );
			} else {
				feedbackConfig.title = new mw.Title( ve.msg( 'visualeditor-suggestionfeedback-link' ) );
			}

			return new mw.Feedback( feedbackConfig );
		} );
	}
	this.feedbackPromise.then( ( feedback ) => {
		feedback.launch( contents );
	} );
};

/**
 * Handle change events on the action set
 */
mw.editcheck.EditCheckActionWidget.prototype.onActionsChange = function () {
	let hasVisibleActions = false;
	this.$actions.children( '.oo-ui-actionWidget' ).detach();
	this.actions.get().forEach( ( actionWidget ) => {
		this.$actions.append( actionWidget.$element );
		hasVisibleActions = hasVisibleActions || actionWidget.isVisible();
	} );
	this.$actions.toggleClass( 'oo-ui-element-hidden', !hasVisibleActions );
};

/**
 * @inheritdoc
 */
mw.editcheck.EditCheckActionWidget.prototype.setDisabled = function ( disabled ) {
	// Calling setDisabled on the parent doesn't do anything useful,
	// and causes the icon to become the wrong color due to an
	// upstream bug
	// Parent method
	// OO.ui.Widget.prototype.setDisabled.call( this, disabled );
	this.actions.forEach( null, ( action ) => {
		action.setDisabled( disabled );
	} );
};

/**
 * Handle click events anywhere on the widget
 *
 * @param {jQuery.Event} e Click event
 * @fires mw.editcheck.EditCheckActionWidget#togglecollapse
 */
mw.editcheck.EditCheckActionWidget.prototype.onClick = function ( e ) {
	if ( this.singleAction || !this.collapsible ) {
		return;
	}
	if ( this.$body[ 0 ].contains( e.target ) ) {
		return;
	}
	this.emit( 'togglecollapse' );

	e.preventDefault();
};

/**
 * Handle mouse enter events on the widget
 */
mw.editcheck.EditCheckActionWidget.prototype.onMouseEnter = function () {
	if ( this.fetchSelectionElements ) {
		const selectionElements = this.fetchSelectionElements();
		if ( selectionElements ) {
			selectionElements.forEach( ( element ) => {
				element.$selection.addClass( 've-ce-surface-selection-editCheck-highlighted' );
			} );
		}
	}
};

/**
 * Handle mouse leave events on the widget
 */
mw.editcheck.EditCheckActionWidget.prototype.onMouseLeave = function () {
	if ( this.fetchSelectionElements ) {
		const selectionElements = this.fetchSelectionElements();
		if ( selectionElements ) {
			selectionElements.forEach( ( element ) => {
				element.$selection.removeClass( 've-ce-surface-selection-editCheck-highlighted' );
			} );
		}
	}
};

/**
 * Set the selection elements for this action
 *
 * @param {Function} fetchSelectionElements Function that returns an array of selection elements (ve.ce.SelectionManager.SelectionElements[])
 */
mw.editcheck.EditCheckActionWidget.prototype.setFetchSelectionElements = function ( fetchSelectionElements ) {
	this.fetchSelectionElements = fetchSelectionElements;
};

/**
 * Toggle the collapsed state of the widget
 *
 * @param {boolean} [collapsed] The new collapsed state, toggles if unset
 */
mw.editcheck.EditCheckActionWidget.prototype.toggleCollapse = function ( collapsed ) {
	if ( !this.collapsible ) {
		collapsed = true;
	}
	const previousState = this.collapsed;
	// Assume that the widget being expanded means the suggestion/check is seen.
	// (For instrumentation and tagging purposes per T412334)
	if ( !collapsed && previousState ) {
		this.emit( 'actionSeen' );
	}
	this.collapsed = collapsed !== undefined ? collapsed : !this.collapsed;
	this.$element.toggleClass( 've-ui-editCheckActionWidget-collapsed', this.collapsed );

	if ( this.collapsed ) {
		this.$element.removeClass( 've-ui-editCheckActionWidget-rollIn-next ve-ui-editCheckActionWidget-rollIn-previous' );
	}

	if ( this.collapsed && previousState !== this.collapsed && this.feedbackDeferred ) {
		this.feedbackDeferred.reject();
	}
};

/**
 * Show a feedback panel
 *
 * @param {Object} data
 * @param {string} [data.description]
 * @param {Object[]} data.choices
 * @param {boolean} [data.allowInSuggestions=false]
 * @param {boolean} [data.suppressFeedback=false]
 * @return {jQuery.Promise} Promise which resolves when feedback is submitted or is rejected when back is chosen
 */
mw.editcheck.EditCheckActionWidget.prototype.showFeedback = function ( data ) {
	const deferred = this.feedbackDeferred = ve.createDeferred();
	if ( this.suggestion && !data.allowInSuggestions ) {
		// Suggestions bypass feedback surveys
		return deferred.resolve().promise();
	}

	const form = new OO.ui.FieldsetLayout( {
		classes: [ 've-ui-editCheckActionWidget-feedback' ]
	} );
	const answerRadioSelect = new OO.ui.RadioSelectWidget( {
		items: data.choices.map( ( choice ) => new OO.ui.RadioOptionWidget( choice ) )
	} );
	const submit = new OO.ui.ButtonInputWidget( {
		label: ve.msg( 'editcheck-dialog-action-submit' ),
		flags: [ 'progressive', 'primary' ],
		disabled: true
	} );
	const back = new OO.ui.ButtonInputWidget( {
		label: ve.msg( 'editcheck-dialog-action-back' ),
		flags: [ 'safe', 'back' ],
		icon: 'previous'
	} );
	answerRadioSelect.on( 'select', () => {
		submit.setDisabled( !answerRadioSelect.findSelectedItem() );
	} );
	form.addItems( [
		new OO.ui.FieldLayout( answerRadioSelect, {
			label: data.description || ve.msg( 'editcheck-reject-description' ),
			align: 'top'
		} ),
		new OO.ui.HorizontalLayout( {
			items: [
				new OO.ui.FieldLayout( back ),
				new OO.ui.FieldLayout( submit )
			]
		} )
	] );
	submit.on( 'click', () => {
		const selectedItem = answerRadioSelect.findSelectedItem();
		const reason = selectedItem && selectedItem.getData();
		if ( reason ) {
			deferred.resolve( reason );
			if ( !data.suppressFeedback ) {
				ve.track( 'activity.editCheck-' + this.name, { action: 'edit-check-feedback-reason-' + reason } );
			}
			// Not gated on suppressFeedback: that hides the per-suggestion event,
			// and this counter holds no suggestion ID.
			ve.track( 'stats.mediawiki_editcheck_feedbackReasons_total', 1, {
				wiki: mw.config.get( 'wgDBname' ),
				kind: this.checkName,
				reason
			} );
		}
	} );
	back.on( 'click', () => {
		deferred.reject();
	} );

	// Feedback items might have links in them:
	ve.targetLinksToNewWindow( form.$element[ 0 ] );

	this.$body.prepend( form.$element );

	if ( !data.suppressFeedback ) {
		ve.track( 'activity.editCheck-' + this.name, { action: 'edit-check-feedback-shown' } );
	}
	// Denominator for feedbackReasons.
	ve.track( 'stats.mediawiki_editcheck_feedbackPrompts_total', 1, {
		wiki: mw.config.get( 'wgDBname' ),
		kind: this.checkName,
		platform: mw.editcheck.getPlatform()
	} );
	return deferred.promise().always( () => {
		// HACK: This causes the answerRadioSelect.onDocumentKeyDownHandler to be unbound
		// otherwise, it'll swallow certain key events (arrow keys, enter, pagedown/up) forever.
		// This was fixed upstream in T403828 but the fix doesn't work in Firefox (T430064)
		answerRadioSelect.$element.trigger( 'blur' );
		form.$element.remove();
		this.feedbackDeferred = null;
	} );
};
