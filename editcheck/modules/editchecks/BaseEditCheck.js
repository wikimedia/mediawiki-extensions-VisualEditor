/**
 * BaseEditCheck
 *
 * Abstract base class for edit checks. Provides common configuration, tagging,
 * and utility methods for subclasses implementing specific edit check logic.
 *
 * Subclasses should implement event handler methods such as onBeforeSave and onDocumentChange.
 *
 * @class
 * @abstract
 * @param {Object} [state] State of the editing session; omit for a check outside a session
 * @param {mw.editcheck.TagStore} [state.tags] Tags of the session; defaults to an empty store
 * @param {ve.init.mw.Target} [state.target] The VisualEditor target
 * @param {boolean} [state.suggestionsVisible=false] Suggestions are visible in the editor
 * @param {Object} [config] Configuration options
 * @param {boolean} [includeSuggestions=false]
 */
mw.editcheck.BaseEditCheck = function MWBaseEditCheck( state, config, includeSuggestions ) {
	state = state || {};
	this.tags = state.tags || new mw.editcheck.TagStore();
	this.target = state.target || null;
	this.suggestionsVisible = !!state.suggestionsVisible;
	// Config from EditCheckFactory#buildConfig already includes the defaults, so this merge does
	// not change it. The merge is necessary for callers that give a partial config.
	this.config = mw.editcheck.mergeConfigs( this.constructor.static.defaultConfig, config );
	this.includeSuggestions = includeSuggestions;
};

/* Inheritance */

OO.initClass( mw.editcheck.BaseEditCheck );

/* Static properties */

mw.editcheck.BaseEditCheck.static.onlyCoveredNodes = false;

mw.editcheck.BaseEditCheck.static.choices = [
	{
		action: 'accept',
		label: OO.ui.deferMsg( 'editcheck-dialog-action-yes' ),
		icon: 'check'
	},
	{
		action: 'reject',
		label: OO.ui.deferMsg( 'editcheck-dialog-action-no' ),
		icon: 'close'
	}
];

// Choices that represent declining to act rather than making a change
mw.editcheck.BaseEditCheck.static.dismissalActions = [ 'dismiss', 'reject', 'keep' ];

mw.editcheck.BaseEditCheck.static.defaultConfig = {
	account: false, // 'loggedin', 'loggedout', false means allow either
	maximumEditCount: 100,
	minimumEditCount: 0,
	ignoreSections: [],
	ignoreLeadSection: false,
	includeSections: true, // any non-array means to include all; array of names means to include only those
	ignoreDisambiguationPages: false,
	ignoreQuotedContent: false,
	showAsCheck: true,
	showAsSuggestion: true,
	extraNamespaces: {} // keyed with namespace names, value is whether they're enabled
};

mw.editcheck.BaseEditCheck.static.title = null;

/**
 * Subtitle of the edit check, shown below the title when the card is expanded
 *
 * Use only for one-line status or scope information that applies to the whole card.
 * Experimental checks get a default subtitle.
 *
 * @type {jQuery|string|Function|OO.ui.HtmlSnippet|null}
 */
mw.editcheck.BaseEditCheck.static.subtitle = null;

/**
 * Main message of the edit check
 *
 * Keep it to 5 lines at most. Link to a guideline rather than explaining it in full.
 *
 * @type {jQuery|string|Function|OO.ui.HtmlSnippet}
 */
mw.editcheck.BaseEditCheck.static.description = null;

/**
 * Who or what flagged the issue
 *
 * - 'ai': identified by a machine learning model
 * - 'human': reported by an editor (e.g. with an inline cleanup template)
 *
 * Shown as a standard attribution footer, see mw.editcheck.EditCheckActionWidget.
 *
 * @type {string|null}
 */
mw.editcheck.BaseEditCheck.static.attribution = null;

/**
 * Attribution text, to replace the default text of the attribution type
 *
 * Use it to be more specific, e.g. to name the type of model.
 *
 * @type {jQuery|string|Function|OO.ui.HtmlSnippet|null}
 */
mw.editcheck.BaseEditCheck.static.attributionLabel = null;

/**
 * Prompt message of the edit check: a question shown before the actions
 *
 * Keep it to 2 lines at most, and only add one when the editor needs it to decide.
 *
 * @type {jQuery|string|Function|OO.ui.HtmlSnippet}
 */
mw.editcheck.BaseEditCheck.static.prompt = null;

/**
 * Action config for each action mode other than the default, keyed by mode
 *
 * Special:EditChecks uses this to show each mode.
 *
 * @type {Object.<string,Object>}
 */
mw.editcheck.BaseEditCheck.static.actionModes = {};

/**
 * Message that describes the change that will have been made
 * should this action be considered successfully completed
 *
 * @type {jQuery|string|Function|OO.ui.HtmlSnippet}
 */
mw.editcheck.BaseEditCheck.static.successResult = null;

/**
 * Whether this check's actions keep their configured type regardless of
 * suggestion status, instead of EditCheckAction#getType overriding it to
 * 'progressive' for suggestions
 *
 * Used in the case of the 'success' styling being added to SystemMessage EditChecks
 *
 * @type {boolean}
 */
mw.editcheck.BaseEditCheck.static.fixedType = false;

mw.editcheck.BaseEditCheck.static.canBeStale = false;

// System checks should be excluded from suggestion counts,
// editChecksArePossible, and other misc bookkeeping
mw.editcheck.BaseEditCheck.static.isSystemCheck = false;

/**
 * Takes focus from the surface to show the check as soon as it is detected (on mobile)
 *
 * On desktop the check cards are always visible so
 * this config does nothing.
 *
 * @type {boolean}
 */
mw.editcheck.BaseEditCheck.static.takesFocus = false;

/* Static methods */

/**
 * Get the value of a config option for the current mode (check or suggestion)
 *
 * @param {string|number|boolean|Object} configValue Config value which might be a scalar or an object with checkMode and/or suggestionMode
 * @param {boolean} suggestion Whether we are checking for suggestion mode
 * @return {string|number|boolean} Config value for the current mode, or false if not set
 */
mw.editcheck.BaseEditCheck.static.getModeConfigValue = function ( configValue, suggestion ) {
	if ( typeof configValue === 'object' ) {
		if ( suggestion ) {
			return Object.prototype.hasOwnProperty.call( configValue, 'suggestionMode' ) ? configValue.suggestionMode : false;
		} else {
			return Object.prototype.hasOwnProperty.call( configValue, 'checkMode' ) ? configValue.checkMode : false;
		}
	}

	// Legacy scalar values only apply in check mode.
	return suggestion ? false : configValue;
};

/**
 * Find out if any conditions in the provided config are met
 *
 * @param {Object} config Configuration options
 * @param {ve.dm.Document} [documentModel] if attached to a known document
 * @param {ve.init.mw.ArticleTarget} [target] Current target, needed for talk-page config filters
 * @param {boolean} [suggestion=false] Whether we are checking for suggestion mode
 * @return {boolean} Whether the config matches
 */
mw.editcheck.BaseEditCheck.static.doesConfigMatch = function ( config, documentModel = undefined, target = undefined, suggestion = false ) {
	const show = suggestion ? config.showAsSuggestion : config.showAsCheck;
	if ( !show && !mw.editcheck.experimental ) {
		return false;
	}

	// Skip account status checks when forceEnable is set
	// (forceEnable should only bypass account configs, not ones that are integral to the check working as intended, such as category)
	if ( !mw.editcheck.forceEnable ) {
		const account = this.getModeConfigValue( config.account, suggestion );
		const maximumEditCount = this.getModeConfigValue( config.maximumEditCount, suggestion );
		const minimumEditCount = this.getModeConfigValue( config.minimumEditCount, suggestion );

		// account status:
		// loggedin, loggedout, or any-other-value meaning 'both'
		// we'll count temporary users as "logged out" by using isNamed here
		if ( account === 'loggedout' && mw.user.isNamed() ) {
			return false;
		}
		if ( account === 'loggedin' && !mw.user.isNamed() ) {
			return false;
		}
		const userEditCount = mw.config.get( 'wgUserEditCount', 0 );
		// some checks are only shown for newer users
		if ( maximumEditCount !== false && userEditCount > maximumEditCount ) {
			return false;
		}
		// and some checks are only shown for more experienced users
		if ( minimumEditCount !== false && userEditCount < minimumEditCount ) {
			return false;
		}
	}
	if ( documentModel ) {
		if ( config.inCategory || config.notInCategory ) {
			const categories = documentModel.getOrInsertCachedData( () => {
				// Find inline categories
				const categoryTitles = documentModel.getMetaList().getItemsInGroup( 'mwCategory' )
					.map( ( metaItem ) => metaItem.element.attributes.category );

				// Also check for template-generated categories
				const candidateElements = [];
				documentModel.getNodesByType( 'mwTransclusionInline' ).concat(
					documentModel.getNodesByType( 'mwTransclusionBlock' )
				).forEach( ( node ) => {
					const domElements = node.fetchGeneratedContents() || [];
					domElements.forEach( ( domElement ) => {
						if ( ve.dm.MWCategoryMetaItem.static.matchTagNames.includes( domElement.tagName.toLowerCase() ) ) {
							candidateElements.push( domElement );
						}
						candidateElements.push( ...domElement.querySelectorAll( ve.dm.MWCategoryMetaItem.static.matchTagNames.join( ',' ) ) );
					} );
				} );
				candidateElements.forEach( ( domElement ) => {
					if ( ve.dm.modelRegistry.matchElement( domElement ) === 'mwCategory' ) {
						const targetData = mw.libs.ve.getTargetDataFromHref(
							domElement.getAttribute( 'href' ),
							documentModel.getHtmlDocument()
						);
						if ( targetData.isInternal ) {
							// Remove the sort key
							categoryTitles.push( targetData.title.split( '#' )[ 0 ] );
						}
					}
				} );

				return categoryTitles.map( ( category ) => {
					const title = mw.Title.newFromText( category );
					return title ? title.getMainText() : category;
				} );
			}, 'editcheck-categories' );

			const normalizeTitle = mw.editcheck.normalizeTitle;

			const inCategory = ( config.inCategory || [] ).map( normalizeTitle );
			const notInCategory = ( config.notInCategory || [] ).map( normalizeTitle );

			// Is the page in any of the specified categories?
			if ( inCategory.length && !categories.some(
				( category ) => inCategory.includes( category )
			) ) {
				return false;
			}
			if ( notInCategory.length && categories.some(
				( category ) => notInCategory.includes( category )
			) ) {
				return false;
			}
		}
		if ( config.hasTemplate || config.lacksTemplate ) {
			// By class rather than by name because we want the subclasses as well.
			const templates = documentModel.getOrInsertCachedData( () => {
				const dmTemplates = new Set();
				documentModel.getNodesByType( ve.dm.MWTransclusionNode, false ).forEach( ( node ) => {
					node.getPartsList().forEach( ( part ) => {
						if ( part.templatePage ) {
							// part.template varies depending on how it was specified, so normalize via mw.Title
							const title = mw.Title.newFromText( part.templatePage );
							if ( title ) {
								dmTemplates.add( title.getMainText() );
							}
						}
					} );
				} );
				return dmTemplates;
			}, 'editcheck-templates' );
			if ( config.hasTemplate && !config.hasTemplate.some(
				( template ) => templates.has( template )
			) ) {
				return false;
			}
			if ( config.lacksTemplate && config.lacksTemplate.some(
				( template ) => templates.has( template )
			) ) {
				return false;
			}
		}
	}
	if (
		config.talkPageInCategory || config.talkPageNotInCategory ||
		config.talkPageHasTemplate || config.talkPageLacksTemplate
	) {
		// Fetched server-side as part of the page's VE metadata, so this is always
		// already available.
		const talkPageData = mw.editcheck.getTalkPageData( target );
		if ( config.talkPageInCategory || config.talkPageNotInCategory ) {
			const talkPageInCategory = ( config.talkPageInCategory || [] ).map( mw.editcheck.normalizeTitle );
			const talkPageNotInCategory = ( config.talkPageNotInCategory || [] ).map( mw.editcheck.normalizeTitle );

			if ( talkPageInCategory.length && !talkPageData.categories.some(
				( category ) => talkPageInCategory.includes( category )
			) ) {
				return false;
			}
			if ( talkPageNotInCategory.length && talkPageData.categories.some(
				( category ) => talkPageNotInCategory.includes( category )
			) ) {
				return false;
			}
		}
		if ( config.talkPageHasTemplate || config.talkPageLacksTemplate ) {
			const talkPageHasTemplate = config.talkPageHasTemplate || [];
			const talkPageLacksTemplate = config.talkPageLacksTemplate || [];

			if ( talkPageHasTemplate.length && !talkPageHasTemplate.some(
				( template ) => talkPageData.templates.includes( template )
			) ) {
				return false;
			}
			if ( talkPageLacksTemplate.length && talkPageLacksTemplate.some(
				( template ) => talkPageData.templates.includes( template )
			) ) {
				return false;
			}
		}
	}
	return true;
};

/* Methods */

/**
 * Get the session state this check was made with, e.g. to make another check in the same session
 *
 * @return {Object} See the state parameter of the constructor
 */
mw.editcheck.BaseEditCheck.prototype.getState = function () {
	return {
		tags: this.tags,
		target: this.target,
		suggestionsVisible: this.suggestionsVisible
	};
};

/**
 * Get the name of the check type
 *
 * @return {string} Check type name
 */
mw.editcheck.BaseEditCheck.prototype.getName = function () {
	return this.constructor.static.name;
};

/**
 * Check if the edit check can be stale
 *
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.canBeStale = function () {
	return this.constructor.static.canBeStale;
};

/**
 * Check whether this check is a system utility check
 *
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isSystemCheck = function () {
	return this.constructor.static.isSystemCheck;
};

/**
 * Get actions to show before save
 *
 * @abstract
 * @param {ve.dm.Surface} surfaceModel
 * @return {mw.editcheck.EditCheckAction[]|Promise[]|mw.editcheck.EditCheckAction|Promise} Action, or Promise which resolves with an Action or null
 */
mw.editcheck.BaseEditCheck.prototype.onBeforeSave = null;

/**
 * Get actions to show when document changed
 *
 * @abstract
 * @param {ve.dm.Surface} surfaceModel
 * @return {mw.editcheck.EditCheckAction[]|Promise[]|mw.editcheck.EditCheckAction|Promise} Action, or Promise which resolves with an Action or null
 */
mw.editcheck.BaseEditCheck.prototype.onDocumentChange = null;

/**
 * Get actions to show when the focused branch node changed
 *
 * @abstract
 * @param {ve.dm.Surface} surfaceModel
 * @return {mw.editcheck.EditCheckAction[]|Promise[]|mw.editcheck.EditCheckAction|Promise} Action, or Promise which resolves with an Action or null
 */
mw.editcheck.BaseEditCheck.prototype.onBranchNodeChange = null;

/**
 * User performs an action on an check
 *
 * @abstract
 * @param {string} choice `action` key from static.choices
 * @param {mw.editcheck.EditCheckAction} action
 * @param {ve.ui.Surface} surface
 * @param {mw.editcheck.Controller} controller Controller that shows the action
 * @return {jQuery.Promise|undefined} Promise which resolves when action is complete, or undefined if there's nothing to wait on
 */
mw.editcheck.BaseEditCheck.prototype.act = function ( choice, action ) {
	if ( choice === 'dismiss' ) {
		this.dismiss( action );
	}
};

/**
 * Get the title of the check
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|string|Function|OO.ui.HtmlSnippet}
 */
mw.editcheck.BaseEditCheck.prototype.getTitle = function () {
	return this.constructor.static.title;
};

/**
 * Get the prompt for the check's actions, if any
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|string|Function|OO.ui.HtmlSnippet|undefined}
 */
mw.editcheck.BaseEditCheck.prototype.getPrompt = function () {
	return this.constructor.static.prompt || undefined;
};

/**
 * Get the subtitle of the check, if any
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|string|Function|OO.ui.HtmlSnippet|undefined}
 */
mw.editcheck.BaseEditCheck.prototype.getSubtitle = function () {
	return this.constructor.static.subtitle || undefined;
};

/**
 * Get the attribution type of the check, if any
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {string|undefined} 'ai' or 'human'
 */
mw.editcheck.BaseEditCheck.prototype.getAttribution = function () {
	return this.constructor.static.attribution || undefined;
};

/**
 * Get the attribution text of the check, if any
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|string|Function|OO.ui.HtmlSnippet|undefined}
 */
mw.editcheck.BaseEditCheck.prototype.getAttributionLabel = function () {
	return this.constructor.static.attributionLabel || undefined;
};

/**
 * Get additional content to show in the card body, after the description
 *
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|undefined}
 */
mw.editcheck.BaseEditCheck.prototype.getBodyContent = function () {
	return undefined;
};

/**
 * Get example actions, for Special:EditChecks
 *
 * By default, this makes one action for each action mode (see static.actionModes),
 * using the check's static title, description and choices.
 *
 * A check whose cards show data from the document or an API should override this, and
 * build its actions in the same way as in the editor, but with example data. Then the
 * example cards go through the same rendering code as the real ones.
 *
 * This is called for each place the examples are shown, so it must make new actions each time.
 *
 * @param {boolean} suggestion Show the actions as suggestions
 * @return {mw.editcheck.EditCheckAction[]}
 */
mw.editcheck.BaseEditCheck.prototype.getExampleActions = function ( suggestion ) {
	const actionModes = this.constructor.static.actionModes;
	const modeConfigs = Object.keys( actionModes ).map(
		( mode ) => ve.extendObject( { mode }, actionModes[ mode ] )
	);
	return [ {}, ...modeConfigs ].map( ( modeConfig ) => this.buildExampleAction( suggestion, modeConfig ) );
};

/**
 * Build an action with no fragments, for #getExampleActions
 *
 * @param {boolean} suggestion Show the action as a suggestion
 * @param {Object} [config] Action config, see mw.editcheck.EditCheckAction
 * @param {Function} [ActionClass=mw.editcheck.EditCheckAction] Action class
 * @return {mw.editcheck.EditCheckAction}
 */
mw.editcheck.BaseEditCheck.prototype.buildExampleAction = function ( suggestion, config, ActionClass ) {
	ActionClass = ActionClass || mw.editcheck.EditCheckAction;
	return new ActionClass( ve.extendObject( {
		check: this,
		fragments: [],
		suggestion
	}, config ) );
};

/**
 * @param {mw.editcheck.EditCheckAction} action
 * @return {jQuery|string|Function|OO.ui.HtmlSnippet}
 */
mw.editcheck.BaseEditCheck.prototype.getDescription = function () {
	return this.constructor.static.description;
};

/**
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.takesFocus = function () {
	return this.constructor.static.takesFocus;
};

/**
 * Find out whether the check should be applied
 *
 * This is a general check for its applicability to the viewer / page, rather
 * than a specific check based on the current edit. It's used to filter out
 * checks before any maybe-expensive content analysis happens.
 *
 * @param {ve.dm.Document} [documentModel] if attached to a known document
 * @param {boolean} [suggestion=false] Whether we are checking for suggestion mode
 * @return {boolean} Whether the check should be shown
 */
mw.editcheck.BaseEditCheck.prototype.canBeShown = function ( documentModel = undefined, suggestion = false ) {
	if ( !this.inAllowedNamespace() ) {
		return false;
	}
	// Disambiguation page check
	if ( this.config.ignoreDisambiguationPages && mw.config.get( 'wgVisualEditorPageIsDisambiguation' ) ) {
		return false;
	}
	if ( !this.constructor.static.doesConfigMatch( this.config, documentModel, this.target, suggestion ) ) {
		return false;
	}
	return true;
};

/**
 * Check whether the current page is in an allowed namespace
 *
 * "Allowed" means the main namespace, or any namespace whose name is listed
 * in config.extraNamespaces.
 *
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.inAllowedNamespace = function () {
	const currentNamespace = mw.config.get( 'wgNamespaceNumber' );
	const namespaces = mw.config.get( 'wgNamespaceIds' ); // { "name": id }
	// Checks are always allowed in the main namespace
	if ( currentNamespace === namespaces[ '' ] ) {
		return true;
	}
	if ( this.config.extraNamespaces ) {
		for ( const [ namespaceName, enabled ] of Object.entries( this.config.extraNamespaces ) ) {
			const normalizedName = namespaceName.toLowerCase().replace( / /g, '_' );
			if ( enabled && namespaces[ normalizedName ] === currentNamespace ) {
				return true;
			}
		}
	}
	return false;
};

/**
 * Get content ranges where at least the minimum about of text has been changed
 *
 * @param {ve.dm.Document} documentModel
 * @return {ve.Range[]}
 */
mw.editcheck.BaseEditCheck.prototype.getModifiedContentRanges = function ( documentModel ) {
	return this.getModifiedRanges( documentModel, this.constructor.static.onlyCoveredNodes, true );
};

/**
 * Get annotation ranges where at least some content has been modified
 *
 * @param {ve.dm.Document} documentModel
 * @param {ve.Range[]} modifiedContentRanges Modified content ranges for the whole document
 * @param {string[]} [names] Names of annotations to filter for
 * @param {ve.dm.ContentBranchNode} [scopeNode] Node to check within
 * @return {ve.dm.LinearData.AnnotationRange[]} Annotation ranges, containing an annotation and its range
 */
mw.editcheck.BaseEditCheck.prototype.getModifiedAnnotationRanges = function ( documentModel, modifiedContentRanges, names, scopeNode ) {
	return ( scopeNode || documentModel.getDocumentNode() ).getAnnotationRanges().filter(
		// Try to apply fastest filters first
		( annRange ) => mw.editcheck.rangesContainRange( modifiedContentRanges, annRange.range ) &&
			( !names || names.includes( annRange.annotation.name ) ) &&
			!this.isDismissedRange( annRange.range ) &&
			// isRangeInValidSection is relatively expensive, so check last
			this.isRangeInValidSection( annRange.range, documentModel )
	);
};

/**
 * Get content ranges where at least the minimum about of text has been added
 *
 * @param {ve.dm.Document} documentModel
 * @return {ve.Range[]}
 */
mw.editcheck.BaseEditCheck.prototype.getAddedContentRanges = function ( documentModel ) {
	return this.getAddedRanges( documentModel, this.constructor.static.onlyCoveredNodes, true );
};

/**
 * Get ContentBranchNodes where some text has been changed
 *
 * @param {ve.dm.Document} documentModel
 * @return {ve.dm.ContentBranchNode[]}
 */
mw.editcheck.BaseEditCheck.prototype.getModifiedContentBranchNodes = function ( documentModel ) {
	const modified = new Set();
	this.getModifiedRanges( documentModel, false, true ).forEach( ( range ) => {
		if ( !range.isCollapsed() ) {
			modified.add( documentModel.getBranchNodeFromOffset( range.start ) );
		}
	} );
	return Array.from( modified );
};

/**
 * Find nodes that were added during the edit session
 *
 * @param {ve.dm.Document} documentModel
 * @param {string|Function} [type] Node type name or node constructor to find, or all nodes if false
 * @return {ve.dm.Node[]}
 */
mw.editcheck.BaseEditCheck.prototype.getAddedNodes = function ( documentModel, type ) {
	return documentModel.getOrInsertCachedData( () => {
		const matchedNodes = [];
		if ( this.includeSuggestions ) {
			if ( type ) {
				return documentModel.getNodesByType( type, true );
			}
			return documentModel.selectNodes( documentModel.getDocumentRange(), 'covered' )
				.map( ( node ) => node.node );
		}
		this.getModifiedRanges( documentModel ).forEach( ( range ) => {
			const nodes = documentModel.selectNodes( range, 'covered' );
			nodes.forEach( ( node ) => {
				if ( !type || node.node.getType() === type ) {
					matchedNodes.push( node.node );
				} else if ( type instanceof Function ) {
					const nodeType = node.node.constructor;
					if ( nodeType === type || nodeType.prototype instanceof type ) {
						matchedNodes.push( node.node );
					}
				}
			} );
		} );
		return matchedNodes;
	}, 'editcheck-addednodes', this.includeSuggestions, type );
};

/**
 * Get content ranges which have been inserted
 *
 * @param {ve.dm.Document} documentModel
 * @param {boolean} coveredNodesOnly Only include ranges which cover the whole of their node
 * @param {boolean} onlyContentRanges Only return ranges which are content branch node interiors
 * @return {ve.Range[]}
 */
mw.editcheck.BaseEditCheck.prototype.getAddedRanges = function ( documentModel, coveredNodesOnly, onlyContentRanges ) {
	return this.getModifiedRanges( documentModel, coveredNodesOnly, onlyContentRanges, true );
};

/**
 * Get content ranges which have been modified
 *
 * In suggestion mode, this will return all content ranges.
 *
 * @param {ve.dm.Document} documentModel
 * @param {boolean} coveredNodesOnly Only include ranges which cover the whole of their node
 * @param {boolean} onlyContentRanges Only return ranges which are content branch node interiors
 * @param {boolean} onlyPureInsertions Only return ranges which didn't replace any other content
 * @return {ve.Range[]}
 */
mw.editcheck.BaseEditCheck.prototype.getModifiedRanges = function ( documentModel, coveredNodesOnly, onlyContentRanges, onlyPureInsertions ) {
	if ( !this.includeSuggestions && !documentModel.completeHistory.getLength() ) {
		return [];
	}
	const flagKeys = [ this.includeSuggestions, coveredNodesOnly, onlyContentRanges, onlyPureInsertions ];
	return documentModel.getOrInsertCachedData( () => {
		let candidates = [];
		if ( this.includeSuggestions ) {
			candidates = documentModel.getDocumentNode().getChildren()
				.filter( ( branchNode ) => !( branchNode instanceof ve.dm.InternalListNode ) )
				.map( ( branchNode ) => branchNode.getRange() );
		} else {
			let operations;
			try {
				operations = documentModel.completeHistory.squash().transactions[ 0 ].operations;
			} catch ( err ) {
				// TransactionSquasher can sometimes throw errors; until T333710 is
				// fixed just count this as not needing a reference.
				mw.errorLogger.logError( err, 'error.visualeditor' );
				return [];
			}

			const opIsNoOp = ( op ) => (
				// This is a no-op operation that added-and-removed
				// identical content. TransactionSquasher will
				// generate these operations when undo/redo have been used.
				op.insert.length === op.remove.length &&
				ve.compare( op.insert, op.remove )
			);

			let offset = 0;
			const endOffset = documentModel.getDocumentRange().end;
			operations.every( ( op ) => {
				if ( op.type === 'retain' ) {
					offset += op.length;
				} else if ( op.type === 'replace' ) {
					const insertedRange = new ve.Range( offset, offset + op.insert.length );
					offset += op.insert.length;
					// 1. Only trigger if the check is a pure insertion with no
					// adjacent content removed (T340088), or if we're allowing
					// non-pure insertions. Either way, a pure removal won't be included.
					if (
						!opIsNoOp( op ) && (
							( !onlyPureInsertions && op.insert.length > 0 ) ||
							// Only removals of content count, not element open/closes.
							// TODO: this could be extended so removals of inline elements do count
							!op.remove.some( ( item ) => !ve.dm.LinearData.static.isElementData( item ) )
						)
					) {
						candidates.push( insertedRange );
					}
				}
				// Reached the end of the doc / start of internal list, stop searching
				return offset < endOffset;
			} );
		}
		const ranges = [];
		candidates.forEach( ( range ) => {
			if ( onlyContentRanges ) {
				ve.batchPush(
					ranges,
					// 2. Only fully inserted paragraphs (ranges that cover the whole node) (T345121)
					this.getContentRangesFromRange( documentModel, range, coveredNodesOnly )
				);
			} else {
				ranges.push( range );
			}
		} );
		return ranges;
	}, 'editcheck-modifiedranges', ...flagKeys )
		.filter( ( range ) => this.isRangeValid( range, documentModel ) );
};

/**
 * Return the content ranges (content branch node interiors) contained within a range
 *
 * For a content branch node entirely contained within the range, its entire interior
 * range will be included. For a content branch node overlapping with the range boundary,
 * only the covered part of its interior range will be included.
 *
 * @param {ve.dm.Document} documentModel The documentModel to search
 * @param {ve.Range} range The range to include
 * @param {boolean} covers Only include ranges which cover the whole of their node
 * @return {ve.Range[]} The contained content ranges (content branch node interiors)
 */
mw.editcheck.BaseEditCheck.prototype.getContentRangesFromRange = function ( documentModel, range, covers ) {
	const ranges = [];
	documentModel.selectNodes( range, 'branches' ).forEach( ( spec ) => {
		if (
			spec.node.canContainContent() && (
				!covers || (
					!spec.range || // an empty range means the node is covered
					spec.range.equalsSelection( spec.nodeRange )
				)
			)
		) {
			ranges.push( spec.range || spec.nodeRange );
		}
	} );
	return ranges;
};

/**
 * Test whether the range is valid for the check to apply
 *
 * @param {ve.Range} range
 * @param {ve.dm.Document} documentModel
 * @param {Object} [config] Override config to use instead of the check's default
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isRangeValid = function ( range, documentModel, config ) {
	if ( !this.isRangeInValidSection( range, documentModel, config ) ) {
		return false;
	}
	if ( ( config || this.config ).ignoreQuotedContent && this.isOffsetQuoted( range.start, documentModel ) ) {
		return false;
	}
	return true;
};

/**
 * Check if a range's content matches the expected text
 *
 * Uses #findText instead of ve.dm.SurfaceFragment#getText, which is helpful
 * when the range being checked here was itself originally found with #findText.
 * It keeps the comparison consistent with how the range was identified in the
 * first place, whereas #getText applies case sensitivity and Unicode normalization
 * differently.
 *
 * @param {ve.dm.Document} documentModel
 * @param {ve.Range} range Range to check
 * @param {string} text Expected text content of the range
 * @param {boolean} [caseSensitiveString=true] Whether the comparison is case sensitive
 * @return {boolean} Whether the range's content matches the text
 */
mw.editcheck.BaseEditCheck.prototype.doesRangeContentMatch = function ( documentModel, range, text, caseSensitiveString = true ) {
	return documentModel.findText(
		text,
		{ searchRange: range, caseSensitiveString }
	).some( ( foundRange ) => foundRange.equals( range ) );
};

/**
 * Get the heading hierarchy at a given range
 *
 * @param {number} offset
 * @param {ve.dm.Document} documentModel
 * @return {ve.dm.MWHeadingNode[]} Heading nodes from nearest to furthest
 */
mw.editcheck.BaseEditCheck.prototype.getHeadingHierarchyFromOffset = function ( offset, documentModel ) {
	const headings = this.getHeadingsFromDocument( documentModel );
	if ( !headings.length ) {
		return [];
	}
	let headingIndex = headings.findIndex( ( heading ) => heading.getRange().start > offset );

	if ( headingIndex === -1 ) {
		headingIndex = headings.length;
	}
	headingIndex--;

	const headingHierarchy = [];
	let minLevelSeen = Infinity;
	while ( headingIndex >= 0 ) {
		const nextHeading = headings[ headingIndex ];
		const level = nextHeading.getAttribute( 'level' );
		if ( level < minLevelSeen ) {
			headingHierarchy.push( nextHeading );
			minLevelSeen = level;
			if ( minLevelSeen <= 1 ) {
				// <h1> is the highest level, no need to search further
				break;
			}
		}
		headingIndex--;
	}
	return headingHierarchy;
};

mw.editcheck.BaseEditCheck.prototype.getHeadingsFromDocument = function ( documentModel ) {
	return documentModel.getOrInsertCachedData( () => (
		documentModel.getNodesByType( 'mwHeading', true )
	), 'editcheck-headings' );
};

/**
 * Check if a modified range is a section we allow
 *
 * This checks config.ignoreSections and config.includeSections, which are
 * arrays containing strings that will be compared to the heading names. As a
 * special-case, an empty string will be treated as referring to the lead
 * section. Articles that don't contain any headings at all are "stubs" and
 * won't be treated as having a lead section.
 *
 * @param {ve.Range} range
 * @param {ve.dm.Document} documentModel
 * @param {Object} [config] Override config to use instead of the check's default
 * @return {boolean} Whether the range is in a section we don't ignore
 */
mw.editcheck.BaseEditCheck.prototype.isRangeInValidSection = function ( range, documentModel, config ) {
	config = config || this.config;
	let ignoreSections = config.ignoreSections || [];
	const includeSections = config.includeSections;
	const shouldIncludeSections = Array.isArray( includeSections );
	if ( config.ignoreLeadSection && !ignoreSections.includes( '' ) ) {
		// backwards compatibility.
		// Copy the array, because config.ignoreSections is shared between check
		// instances. (T435714)
		ignoreSections = ignoreSections.concat( [ '' ] );
	}
	if ( ignoreSections.length === 0 && !shouldIncludeSections ) {
		// No restrictions, so skip the rest
		return true;
	}
	const headingHierarchy = this.getHeadingHierarchyFromOffset( range.start, documentModel );

	if ( headingHierarchy.length === 0 ) {
		// There's no preceding heading, so work out if we count as being in a
		// lead section. It's only a lead section if there are more headings
		// later in the document, otherwise it's just a stub article.
		if ( this.getHeadingsFromDocument( documentModel ).some(
			( heading ) => heading.getRange().start > range.start
		) ) {
			if ( shouldIncludeSections ) {
				return includeSections.includes( '' );
			}
			return !ignoreSections.includes( '' );
		}
		// We're in a non-sectioned document, so ignoreSections can't apply.
		// We can skip the checks below by just seeing whether there are any
		// includeSections restrictions present at all. (Just like ignoring
		// the lead wouldn't count, explicitly including the lead also wouldn't.)
		return !shouldIncludeSections;
	}

	const compare = this.constructor.static.getSectionCollator( documentModel.getLang() ).compare;

	// Climb the heirarchy bottom-up and return the first time we find an
	// ignored or excluded section
	for ( let i = 0; i < headingHierarchy.length; i++ ) {
		const headingText = documentModel.data.getText( false, headingHierarchy[ i ].getRange() );
		if ( shouldIncludeSections && includeSections.some( ( section ) => compare( headingText, section ) === 0 ) ) {
			return true;
		}
		if ( ignoreSections.length > 0 && ignoreSections.some( ( section ) => compare( headingText, section ) === 0 ) ) {
			return false;
		}
	}

	// Nothing matched, so return true only if we weren't restricting to specific sections
	return !shouldIncludeSections;
};

// Construction of an Intl.Collator is expensive, so keep one for each language.
mw.editcheck.BaseEditCheck.static.sectionCollators = new Map();

/**
 * Get a collator to compare section names
 *
 * @static
 * @param {string} lang Language code
 * @return {Intl.Collator}
 */
mw.editcheck.BaseEditCheck.static.getSectionCollator = function ( lang ) {
	const collators = mw.editcheck.BaseEditCheck.static.sectionCollators;
	if ( !collators.has( lang ) ) {
		collators.set( lang, new Intl.Collator( lang, { sensitivity: 'accent' } ) );
	}
	return collators.get( lang );
};

mw.editcheck.BaseEditCheck.static.quoteGroupings = new Map( [
	// This groups various quote-types together so we'll know which count
	// as opening/closing each other.
	// See: https://en.wikipedia.org/wiki/Quotation_mark#Summary_table
	// [ character, grouping ]
	[ '"', '"' ], // plain quotation mark
	[ '“', '“' ], [ '”', '“' ], [ '„', '“' ], // various curly quotes
	[ '‘', '‘' ], [ '’', '‘' ], [ '‚', '‘' ], // curly single quotes (that last one is SINGLE LOW-9 QUOTATION MARK, not a comma)
	[ '「', '「' ], [ '」', '「' ], // CJK brackets
	[ '『', '『' ], [ '』', '『' ], // CJK brackets
	[ '«', '«' ], [ '»', '«' ], // guillemets
	[ '‹', '‹' ], [ '›', '‹' ], // guillemets
	[ '《', '《' ], [ '》', '《' ], // "Far East angle bracket quotation marks"
	[ '⟪', '⟪' ], [ '⟫', '⟪' ],
	[ '⟨', '⟨' ], [ '⟩', '⟨' ]
] );

/**
 * Check if a specific offset in the document counts as being quoted
 *
 * This is approximate because "quoted" is complicated. Various types of
 * quotes are grouped together, and we count whether there's an odd number of
 * any group preceding the offset within the current content-containing
 * node.
 *
 * Special attention is paid to distinguishing apostrophes from single-quotes,
 * and blockquote nodes are explicitly always quoted.
 *
 * @param {number} offset
 * @param {ve.dm.Document} documentModel
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isOffsetQuoted = function ( offset, documentModel ) {
	const closestBlockNode = documentModel.getNearestNodeMatching( ( nodeType ) => (
		ve.dm.nodeFactory.canNodeContainContent( nodeType )
	), offset, -1, 0 );
	if ( !closestBlockNode ) {
		// You'd need a really weird range to manage this, but just in case
		return false;
	}
	if ( closestBlockNode.hasMatchingAncestor( 'blockquote' ) ) {
		return true;
	}
	// This is going to ignore template content, which might be non-ideal in
	// some edge cases. A future enhancement could be to allow configuration
	// of templates that count as unbalanced quotes.
	// Fetch to offset+1 because we want inclusive.
	const data = documentModel.data;
	const dataString = new ve.dm.DataString( data.getData() );
	const quotes = new Map();
	for ( let i = closestBlockNode.getRange().start; i < offset + 1; i++ ) {
		const character = dataString.read( i );
		if ( character ) {
			let quote = false;
			if ( character === '\'' ) {
				// The single non-curly quote requires extra work to be distinguished from an apostrophe
				if (
					// If it's at the beginning it must be a quote
					data.isOpenElementData( i - 1 ) ||
					// Otherwise, check whether it looks like a break compared
					// to the previous character. Note: unicodeJS does
					// somewhat-complicated things here to look back and
					// decide whether this is a break, so it actually does
					// need the entire data -- just [previous,item] would not work.
					unicodeJS.wordbreak.isBreak( dataString, i )
				) {
					const previousCharacter = dataString.read( i - 1 );
					if (
						previousCharacter && mw.config.get( 'wgContentLanguage' ) === 'en' &&
						previousCharacter === 's' && ( quotes.get( '\'' ) || 0 ) % 2 === 0
					) {
						// One extra check to rule out English's possessive
						// apostrophes following a `s`. There's no way to
						// tell the difference between a closing single-quote
						// and a possessive, but we can say that they can't
						// count as opening quotes.
						continue;
					}
					quote = '\'';
				}
			} else {
				quote = this.constructor.static.quoteGroupings.get( character );
			}
			if ( quote ) {
				quotes.set( quote, ( quotes.get( quote ) || 0 ) + 1 );
			}
		}
	}
	return Array.from( quotes.values() ).some( ( count ) => count % 2 === 1 );
};

/**
 * Dismiss a check action
 *
 * @param {mw.editCheck.EditCheckAction} action
 */
mw.editcheck.BaseEditCheck.prototype.dismiss = function ( action ) {
	// A dismissal always wins over an earlier #intendComplete, e.g. from a
	// cancellable workflow that didn't get explicitly cancelled.
	action.cancelComplete();
	this.tag( 'dismissed', action );
};

/**
 * Tag a check action
 *
 * TODO: This is asymmetrical. Do we want to split this into two functions, or
 * unify isTaggedRange/isTaggedId into one function?
 *
 * @param {string} tag
 * @param {mw.editCheck.EditCheckAction} action
 */
mw.editcheck.BaseEditCheck.prototype.tag = function ( tag, action ) {
	const name = action.getTagName();
	if ( action.id ) {
		this.tags.tagId( name, tag, action.id );
	} else {
		this.tagFragments( tag, action.fragments, false, name );
	}
};

/**
 * Tag a set of fragments
 *
 * @param {string} tag
 * @param {ve.dm.SurfaceFragment[]} fragments
 * @param {boolean} [ephemeral] Clear the tag once the selection leaves the tagged range
 * @param {string} [name] Tag namespace; defaults to this check's name
 * @param {boolean} [includeInsertions=false] Grow the tagged range when content is inserted at its edges
 */
mw.editcheck.BaseEditCheck.prototype.tagFragments = function ( tag, fragments, ephemeral, name, includeInsertions ) {
	this.tags.tagFragments( name || this.constructor.static.name, tag, fragments, ephemeral, includeInsertions );
};

/**
 * Remove a tag from the tagged fragments that cover any of a set of fragments
 *
 * @param {string} tag
 * @param {ve.dm.SurfaceFragment[]} fragments
 * @param {string} [name] Tag namespace; defaults to this check's name
 */
mw.editcheck.BaseEditCheck.prototype.untagFragments = function ( tag, fragments, name ) {
	this.tags.untagCoveringFragments( name || this.constructor.static.name, tag, fragments );
};

/**
 * Untag a check action
 *
 * TODO: This is asymmetrical. Do we want to split this into two functions, or
 * unify isTaggedRange/isTaggedId into one function?
 *
 * @param {string} tag
 * @param {mw.editCheck.EditCheckAction} action
 * @return {boolean} Whether anything was untagged
 */
mw.editcheck.BaseEditCheck.prototype.untag = function ( tag, action ) {
	const name = action.getTagName();
	if ( action.id ) {
		return this.tags.untagId( name, tag, action.id );
	}
	this.tags.untagExactFragments( name, tag, action.fragments );
	return false;
};

/**
 * Check if this type of check has been dismissed covering a specific range
 *
 * @param {ve.Range} range
 * @param {string} name of the tag
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isDismissedRange = function ( range, name ) {
	return this.isTaggedRange( 'dismissed', range, name );
};

/**
 * Check if this type of check has a given tag
 *
 * @param {string} tag
 * @param {ve.Range} range
 * @param {string} name of the tag
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isTaggedRange = function ( tag, range, name ) {
	return this.tags.isTaggedRange( name || this.constructor.static.name, tag, range );
};

/**
 * Check if an action with a given ID has been dismissed
 *
 * @param {string} id
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isDismissedId = function ( id ) {
	return this.isTaggedId( 'dismissed', id );
};

/**
 * Check if an action with a given ID has a given tag
 *
 * @param {string} tag
 * @param {string} id
 * @return {boolean}
 */
mw.editcheck.BaseEditCheck.prototype.isTaggedId = function ( tag, id ) {
	return this.tags.isTaggedId( this.constructor.static.name, tag, id );
};
