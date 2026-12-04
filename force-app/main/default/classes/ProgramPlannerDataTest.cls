@IsTest
private class ProgramPlannerDataTest {
    @TestSetup
    static void setupData() {
        Account customer = new Account(Name='Planner Workspace Test', Type='Customer', Customer_Name__c='Planner Workspace Test');
        insert customer;
        List<Program__c> programs = new List<Program__c>{
            new Program__c(Name='Workspace Target', Account__c=customer.Id),
            new Program__c(Name='Workspace Other', Account__c=customer.Id)
        };
        insert programs;
        List<Area__c> areas = new List<Area__c>{
            new Area__c(Name='Target Greens', Program__c=programs[0].Id, Area_Acres__c=1, Area_Sq_Feet__c=43560, Pref_U_of_M__c='M'),
            new Area__c(Name='Other Greens', Program__c=programs[1].Id, Area_Acres__c=1, Area_Sq_Feet__c=43560, Pref_U_of_M__c='M')
        };
        insert areas;
        List<Application__c> apps = new List<Application__c>{
            new Application__c(Name='Target With Products', Area__c=areas[0].Id, Date__c=Date.today()),
            new Application__c(Name='Target Empty', Area__c=areas[0].Id, Date__c=Date.today()),
            new Application__c(Name='Other Application', Area__c=areas[1].Id, Date__c=Date.today())
        };
        insert apps;
        List<Product2> products = new List<Product2>{
            new Product2(Name='Same Name', ProductCode='PLANNER-A', IsActive=true, Product_Type__c='Liquid', Product_Status__c='Stock', Size__c=128, Floor_Type__c='Floor', Floor_Price__c=1),
            new Product2(Name='Same Name', ProductCode='PLANNER-B', IsActive=true, Product_Type__c='Liquid', Product_Status__c='Stock', Size__c=128, Floor_Type__c='Floor', Floor_Price__c=1)
        };
        insert products;
        insert new List<App_Product__c>{
            new App_Product__c(Application__c=apps[0].Id, Product__c=products[0].Id, Rate2__c=1, Unit_Area__c='OZ/M', Unit_Price__c=10, Unit_Cost__c=1, Units_Required__c=1),
            new App_Product__c(Application__c=apps[0].Id, Product__c=products[1].Id, Rate2__c=1, Unit_Area__c='OZ/M', Unit_Price__c=10, Unit_Cost__c=1, Units_Required__c=1),
            new App_Product__c(Application__c=apps[2].Id, Product__c=products[0].Id, Rate2__c=1, Unit_Area__c='OZ/M', Unit_Price__c=10, Unit_Cost__c=1, Units_Required__c=1)
        };
    }
    @IsTest
    static void productLinksStayWithinProgramAndKeepProductIds() {
        Id programId = [SELECT Id FROM Program__c WHERE Name='Workspace Target' LIMIT 1].Id;
        Id applicationId = [SELECT Id FROM Application__c WHERE Name='Target With Products' LIMIT 1].Id;
        Test.startTest();
        List<App_Product__c> links = ProgramPlannerData.getProductApplications(programId);
        Test.stopTest();
        System.assertEquals(2, links.size(), 'The other program must not leak into these links.');
        Set<Id> products = new Set<Id>();
        for (App_Product__c link : links) {
            products.add(link.Product__c);
            System.assertEquals(applicationId, link.Application__c);
            System.assertEquals('Same Name', link.Product__r.Name);
        }
        System.assertEquals(2, products.size(), 'Identical product names must retain separate product identities.');
    }
    @IsTest
    static void headerWorksForApplicationWithNoProducts() {
        Application__c app = [SELECT Id, Area__c FROM Application__c WHERE Name='Target Empty' LIMIT 1];
        Test.startTest();
        Application__c header = ProgramPlannerData.getApplicationHeader(app.Id);
        Test.stopTest();
        System.assertEquals('Target Empty', header.Name);
        System.assertEquals(app.Area__c, header.Area__c);
        System.assertEquals(43560, header.Area__r.Area_Sq_Feet__c);
        System.assertNotEquals(null, header.Area__r.Program__r.Account__c);
    }
    @IsTest
    static void nullProgramReturnsNoProductLinks() {
        Test.startTest();
        System.assertEquals(0, ProgramPlannerData.getProductApplications(null).size());
        Test.stopTest();
    }
}
