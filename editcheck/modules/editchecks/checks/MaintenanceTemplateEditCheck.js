/**
 * Edit check to detect maintenance templates
 *
 * @class
 * @extends mw.editcheck.BaseEditCheck
 *
 * @constructor
 * @param {Object} [state] See mw.editcheck.BaseEditCheck
 * @param {Object} [config]
 * @param {boolean} [includeSuggestions=false]
 */
mw.editcheck.MaintenanceTemplateEditCheck = function MWMaintenanceTemplateEditCheck() {
	// Parent constructor
	mw.editcheck.MaintenanceTemplateEditCheck.super.apply( this, arguments );
};

/* Inheritance */

OO.inheritClass( mw.editcheck.MaintenanceTemplateEditCheck, mw.editcheck.BaseEditCheck );

/* Static properties */

mw.editcheck.MaintenanceTemplateEditCheck.static.defaultConfig = ve.extendObject( {}, mw.editcheck.BaseEditCheck.static.defaultConfig, {
	showAsCheck: false,
	showAsSuggestion: false,
	templates: {}
} );

mw.editcheck.MaintenanceTemplateEditCheck.static.title = 'Fix flagged issue';

mw.editcheck.MaintenanceTemplateEditCheck.static.description = 'This content needs improvement. Read the notice, fix what it asks for, and then mark it as fixed.';

mw.editcheck.MaintenanceTemplateEditCheck.static.name = 'maintenanceTemplate';

mw.editcheck.MaintenanceTemplateEditCheck.static.attribution = 'human';

mw.editcheck.MaintenanceTemplateEditCheck.static.choices = [
	{
		action: 'delete',
		label: 'Resolve'
	},
	{
		action: 'dismiss'
	}
];

/* Methods */

/**
 * @inheritdoc
 */
mw.editcheck.MaintenanceTemplateEditCheck.prototype.canBeShown = function ( ...args ) {
	if ( !this.config.templates || Object.keys( this.config.templates ).length === 0 ) {
		// Abandon early here if this is unconfigured, to avoid doing the work
		// of fetching templates in the listener.
		return false;
	}

	return mw.editcheck.MaintenanceTemplateEditCheck.super.prototype.canBeShown.call( this, ...args );
};

mw.editcheck.MaintenanceTemplateEditCheck.prototype.onDocumentChange = function ( surfaceModel ) {
	const documentModel = surfaceModel.getDocument();
	return this.getAddedNodes( documentModel, ve.dm.MWTransclusionNode ).map( ( node ) => {
		const range = node.getOuterRange();
		if ( this.isDismissedRange( range ) ) {
			return null;
		}
		return node.getPartsList().map( ( part ) => {
			if ( part.templatePage ) {
				// part.template varies depending on how it was specified, so normalize via mw.Title
				const title = mw.Title.newFromText( part.templatePage );
				const config = title && this.config.templates[ title.getMainText() ];
				if ( config ) {
					const msgkey = `editcheck-maintenancetemplate-${ title.getMainText() }-description`;
					ve.init.platform.addMessages( { [ msgkey ]: config.message } );
					return new mw.editcheck.EditCheckAction( {
						title: config.title,
						message: ve.deferJQueryMsg( msgkey ),
						fragments: [ surfaceModel.getLinearFragment( range ) ],
						check: this
					} );
				}
			}
			return null;
		} );
	} );
};

mw.editcheck.MaintenanceTemplateEditCheck.prototype.act = function ( choice, action, surface ) {
	if ( choice === 'delete' ) {
		action.fragments[ 0 ].removeContent();
		action.select( surface, true );
		action.complete();
		return;
	}

	// Parent method
	return mw.editcheck.MaintenanceTemplateEditCheck.super.prototype.act.apply( this, arguments );
};

/* Registration */

mw.editcheck.editCheckFactory.register( mw.editcheck.MaintenanceTemplateEditCheck );
