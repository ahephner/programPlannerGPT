// Pure transformations shared by the workspace and its local regression checks.
export function visibleApplications(applications, links, areaId = 'All', productId = 'All') {
    const matchingIds = new Set(
        links.filter(line => line.Product__c === productId).map(line => line.Application__c)
    );
    return applications.filter(app =>
        (areaId === 'All' || app.Area__c === areaId) &&
        (productId === 'All' || matchingIds.has(app.Id))
    );
}

export function productOptions(links) {
    const products = new Map();
    links.forEach(line => {
        if (line.Product__c && !products.has(line.Product__c)) {
            const name = line.Product__r?.Name || line.Product_Name__c || 'Unnamed product';
            const code = line.Product__r?.ProductCode;
            products.set(line.Product__c, { label: code ? `${name} (${code})` : name, value: line.Product__c });
        }
    });
    return [
        { label: 'All products', value: 'All' },
        ...[...products.values()].sort((a, b) => a.label.localeCompare(b.label))
    ];
}

export function errorMessage(error) {
    if (Array.isArray(error?.body)) return error.body.map(item => item.message).join(', ');
    return error?.body?.message || error?.message || 'An unexpected error occurred.';
}
