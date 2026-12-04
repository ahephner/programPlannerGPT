/** Read-only queries for the workspace. Existing write/calculation services stay in use. */
public with sharing class ProgramPlannerData {
    @AuraEnabled(cacheable=true)
    public static List<App_Product__c> getProductApplications(Id programId) {
        if (programId == null) return new List<App_Product__c>();
        return [
            SELECT Id, Product__c, Product_Name__c, Product__r.Name,
                   Product__r.ProductCode, Application__c
            FROM App_Product__c
            WHERE Application__r.Area__r.Program__c = :programId
            WITH USER_MODE
        ];
    }

    @AuraEnabled
    public static Application__c getApplicationHeader(Id applicationId) {
        return [
            SELECT Id, Name, Date__c, Note__c, Area__c, Program_ID__c,
                   Multi_Application__c, Parent_Application__c, Prev_App_Id__c,
                   Direct_Ship__c, Tank_Size__c, Spray_Vol__c, Spray_Vol_Meas__c,
                   Area__r.Name, Area__r.Pref_U_of_M__c,
                   Area__r.Area_Sq_Feet__c, Area__r.Area_Acres__c,
                   Area__r.Program__r.Account__c
            FROM Application__c
            WHERE Id = :applicationId
            WITH USER_MODE
            LIMIT 1
        ];
    }
}
